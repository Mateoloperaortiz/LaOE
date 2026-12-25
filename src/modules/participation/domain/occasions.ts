import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { isUniqueViolation } from "@/db/errors";
import { requireFound, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import {
  occasionCancelled,
  occasionClosed,
  scoreRecompute,
  sportsMatchUpdated,
} from "@/domain-events/participation";
import { lockOpenTermPoints, lockTermPoints, TermPointsClosedError } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { bogotaInputToUtc } from "@/shared/lib/dates";
import { LOCAL_INPUT } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import { occasion, occasionKind, sportMatchBoard, sportScoreMode } from "../schema";
import { lockParticipationBatch } from "./locks";
import {
  ASSEMBLY_KINDS,
  canOpenOccasion,
  canTransitionOccasion,
  defaultWindow,
  OCCASION_CATEGORIES,
  OCCASION_STATUSES,
  type OccasionStatus,
  type WindowConfig,
} from "./occasion-pure";
import type { OccasionRow } from "./occasion-reads";
import { newPublicId } from "./public-id-pure";
import { newRotatingSecret } from "./rotating-code-pure";
import { settleScheduleConflicts } from "./schedule-conflicts";

// Ocasiones (ADR-006, ADR-035): ciclo DRAFT → OPEN → CLOSED; CANCELLED con motivo.

const localDateTime = z
  .string()
  .trim()
  .regex(LOCAL_INPUT, { message: t("T-298") });

export const occasionInputSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    kind: z.enum(occasionKind.enumValues).default("ACTIVITY"),
    assemblyKind: z.enum(ASSEMBLY_KINDS).optional(),
    category: z.enum(OCCASION_CATEGORIES).exclude(["INDUCTION"]).default("OTHER"),
    newMembersOnly: z.boolean().default(false),
    sport: z.string().trim().max(80).optional(),
    opponent: z.string().trim().max(120).optional(),
    scoreMode: z.enum(sportScoreMode.enumValues).optional(),
    description: z.string().max(20_000).default(""),
    location: z.string().trim().max(200).default(""),
    startsAt: localDateTime.transform(bogotaInputToUtc),
    endsAt: localDateTime.transform(bogotaInputToUtc).optional(),
    checkInOpensAt: localDateTime.transform(bogotaInputToUtc).optional(),
    checkInClosesAt: localDateTime.transform(bogotaInputToUtc).optional(),
    points: z.coerce.number().int().min(0).max(1000).default(0),
    approval: z.enum(["AUTO", "MANUAL"]).default("AUTO"),
    requireRotatingCode: z.boolean().default(false),
    committeeId: z.string().trim().min(1).optional(),
    editionId: z.string().trim().min(1).optional(),
    /** Encuesta al cerrar (ADR-038): un formulario de miembros que no crea personas. */
    surveyFormId: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().trim().min(1).optional(),
    ),
  })
  .superRefine((input, ctx) => {
    if (input.kind === "ASSEMBLY" && input.assemblyKind === undefined) {
      ctx.addIssue({ code: "custom", path: ["assemblyKind"], message: t("T-573") });
    }
    if (input.kind === "ASSEMBLY" && input.points !== 0) {
      ctx.addIssue({ code: "custom", path: ["points"], message: t("T-572") });
    }
    if (input.kind === "EDITION_SESSION" && input.editionId === undefined) {
      ctx.addIssue({ code: "custom", path: ["editionId"], message: t("T-574") });
    }
    if (input.endsAt !== undefined && input.endsAt <= input.startsAt) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: t("T-298") });
    }
    if (
      input.checkInOpensAt !== undefined &&
      input.checkInClosesAt !== undefined &&
      input.checkInClosesAt <= input.checkInOpensAt
    ) {
      ctx.addIssue({ code: "custom", path: ["checkInClosesAt"], message: t("T-575") });
    }
  });

export type OccasionInput = z.infer<typeof occasionInputSchema>;

/**
 * Lo resuelve el wrapper, antes de la transacción; el término es el que contiene la fecha de
 * inicio.
 */
export interface OccasionContext {
  termId: string;
  window: WindowConfig;
}

/** El error de «esa acción no aplica» (T-578) con el estado de la ocasión, en minúscula. */
export function occasionStateError(status: OccasionStatus): DomainError {
  const label = tLabels("T-568", OCCASION_STATUSES)[status] ?? status;
  return new DomainError(t("T-578", { estado: label.toLowerCase() }));
}

function sportValues(input: OccasionInput) {
  if (input.kind !== "ACTIVITY" || input.category !== "ATHLETIC_MATCH") {
    return { sport: null, opponent: null, scoreMode: "points" as const };
  }
  return {
    sport: input.sport || null,
    opponent: input.opponent || null,
    scoreMode: input.scoreMode ?? "points",
  };
}

function toValues(input: OccasionInput, context: OccasionContext) {
  const window = defaultWindow(input.startsAt, context.window);
  return {
    termId: context.termId,
    title: input.title,
    kind: input.kind,
    assemblyKind: input.kind === "ASSEMBLY" ? (input.assemblyKind ?? null) : null,
    category: input.category,
    ...sportValues(input),
    newMembersOnly: input.newMembersOnly,
    description: input.description,
    location: input.location,
    startsAt: input.startsAt,
    endsAt: input.endsAt ?? null,
    checkInOpensAt: input.checkInOpensAt ?? window.checkInOpensAt,
    checkInClosesAt: input.checkInClosesAt ?? window.checkInClosesAt,
    points: input.kind === "ASSEMBLY" ? 0 : input.points,
    approval: input.approval,
    requireRotatingCode: input.requireRotatingCode,
    committeeId: input.committeeId ?? null,
    editionId: input.kind === "EDITION_SESSION" ? (input.editionId ?? null) : null,
    surveyFormId: input.surveyFormId ?? null,
  };
}

type OccasionValues = ReturnType<typeof toValues>;

/** Campos que se congelan al abrir. */
const FROZEN_FIELDS = [
  "termId",
  "kind",
  "assemblyKind",
  "category",
  "newMembersOnly",
  "startsAt",
  "endsAt",
  "checkInOpensAt",
  "checkInClosesAt",
  "points",
  "approval",
  "requireRotatingCode",
  "committeeId",
  "editionId",
] as const;

function sameValue(a: unknown, b: unknown): boolean {
  return a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
}

/** Lo que la edición escribe: todo en borrador; después, solo lo que no se congeló al abrir. */
function editedValues(before: OccasionRow, values: OccasionValues): Partial<OccasionRow> {
  if (before.status === "DRAFT") {
    return values.requireRotatingCode && !before.rotatingSecret
      ? { ...values, rotatingSecret: newRotatingSecret() }
      : values;
  }
  const frozen = FROZEN_FIELDS.find((field) => !sameValue(before[field], values[field]));
  if (frozen) {
    throw new DomainError(t("T-577"), frozen);
  }
  const { title, description, location, sport, opponent, scoreMode } = values;
  return { title, description, location, sport, opponent, scoreMode };
}

const isPublishedMatch = (row: OccasionRow) =>
  row.kind === "ACTIVITY" && row.category === "ATHLETIC_MATCH" && row.status !== "DRAFT";

/** También versiona un cambio de ficha o una cancelación en la misma transacción de la ocasión. */
async function touchSportMatch(ctx: CommandContext, matchId: string) {
  const [row] = await ctx.tx
    .insert(sportMatchBoard)
    .values({ matchId, version: 1 })
    .onConflictDoUpdate({
      target: sportMatchBoard.matchId,
      set: { version: sql`${sportMatchBoard.version} + 1` },
    })
    .returning({ version: sportMatchBoard.version });
  if (row) await ctx.emit(eventOf(sportsMatchUpdated, { matchId, version: row.version }));
}

/** Editar un partido publicado avisa a su marcador, que en juego ya no cambia de modalidad. */
async function syncEditedMatch(
  ctx: CommandContext,
  before: OccasionRow,
  values: OccasionValues,
): Promise<void> {
  if (!isPublishedMatch(before) || before.status === "CANCELLED") {
    return;
  }
  if (before.scoreMode !== values.scoreMode) {
    const [board] = await ctx.tx
      .select({ status: sportMatchBoard.status })
      .from(sportMatchBoard)
      .where(eq(sportMatchBoard.matchId, before.id));
    if (board && board.status !== "scheduled") throw new DomainError(t("T-5253"), "scoreMode");
  }
  const shown = ["title", "sport", "opponent", "scoreMode", "location"] as const;
  if (shown.some((field) => before[field] !== values[field])) {
    await touchSportMatch(ctx, before.id);
  }
}

function boardElectionError(error: unknown): DomainError | null {
  if (isUniqueViolation(error, "occasion_board_election_unique")) {
    return new DomainError(t("T-576", { tipo: tList("T-565")[1] }), "assemblyKind");
  }
  return null;
}

export async function createOccasion(
  ctx: CommandContext,
  input: OccasionInput,
  context: OccasionContext,
): Promise<{ id: string; publicId: string }> {
  await lockOpenTermPoints(ctx.tx, context.termId);
  const values = toValues(input, context);
  // El alfabeto sin ambiguos da 50 bits: una colisión es improbable, pero se reintenta por si acaso.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const publicId = newPublicId();
    try {
      const row = await writtenRow(
        ctx.tx
          .insert(occasion)
          .values({
            ...values,
            publicId,
            rotatingSecret: input.requireRotatingCode ? newRotatingSecret() : null,
            createdById: ctx.actor.personId,
          })
          .returning({ id: occasion.id, publicId: occasion.publicId }),
      );
      await ctx.audit({
        action: "occasion.created",
        entityType: "occasion",
        entityId: row.id,
        after: { ...values, publicId },
      });
      return row;
    } catch (error) {
      if (isUniqueViolation(error, "occasion_public_id_unique") && attempt < 2) {
        continue;
      }
      throw boardElectionError(error) ?? error;
    }
  }
  throw new Error("No se pudo asignar un publicId");
}

export async function updateOccasion(
  ctx: CommandContext,
  id: string,
  input: OccasionInput,
  context: OccasionContext,
): Promise<void> {
  // Localiza términos sin bloquear la ocasión: el orden es término → ocasión. El UPDATE
  // condicional de abajo rechaza una transición o traslado concurrente.
  const before = await requireRow(ctx.tx.select().from(occasion).where(eq(occasion.id, id)));
  const values = toValues(
    {
      ...input,
      sport: input.sport ?? before.sport ?? undefined,
      opponent: input.opponent ?? before.opponent ?? undefined,
      scoreMode: input.scoreMode ?? before.scoreMode,
    },
    context,
  );
  if (before.status === "DRAFT" && before.termId !== values.termId) {
    for (const termId of [before.termId, values.termId].sort()) {
      await lockOpenTermPoints(ctx.tx, termId);
    }
  }
  const set = editedValues(before, values);
  try {
    const changed = await ctx.tx
      .update(occasion)
      .set(set)
      .where(
        and(
          eq(occasion.id, id),
          eq(occasion.termId, before.termId),
          eq(occasion.status, before.status),
          // La revisión leída decide si hay que validar el cambio de modalidad contra el marcador vivo.
          eq(occasion.scoreMode, before.scoreMode),
        ),
      )
      .returning({ id: occasion.id });
    if (changed.length === 0) {
      throw new DomainError(t("T-260"));
    }
  } catch (error) {
    throw boardElectionError(error) ?? error;
  }
  await ctx.audit({
    action: "occasion.updated",
    entityType: "occasion",
    entityId: id,
    before,
    after: set,
  });
  await syncEditedMatch(ctx, before, values);
  // Cambiar la hora vuelve a mirar sus cruces pendientes (ADR-206).
  if (
    before.status === "DRAFT" &&
    !(sameValue(before.startsAt, values.startsAt) && sameValue(before.endsAt, values.endsAt))
  ) {
    await settleScheduleConflicts(ctx, `o:${id}`);
  }
}

async function transition(
  ctx: CommandContext,
  id: string,
  to: OccasionStatus,
): Promise<OccasionRow> {
  const observed = await requireRow(ctx.tx.select().from(occasion).where(eq(occasion.id, id)));
  // Cancelar afecta varias personas y después barre el término: necesita exclusividad antes de
  // tomar ocasión o rewards. Los demás cambios conservan el compartido. Nunca se asciende después.
  if (to === "CANCELLED") await lockParticipationBatch(ctx.tx);
  const term = await lockTermPoints(
    ctx.tx,
    observed.termId,
    to === "CANCELLED" ? "exclusive" : "shared",
  );
  if (term.pointsClosedAt) {
    throw to === "OPEN" ? new DomainError(t("T-579")) : new TermPointsClosedError();
  }
  const [before] = await ctx.tx.select().from(occasion).where(eq(occasion.id, id)).for("update");
  if (!before || before.termId !== observed.termId) {
    throw new DomainError(t("T-260"));
  }
  if (!canTransitionOccasion(before.status, to)) {
    throw occasionStateError(before.status);
  }
  return before;
}

/** Quién abre una ocasión: ADMIN, o un líder que la opera. */
export interface OccasionOpener {
  isAdmin: boolean;
}

/**
 * Un líder abre por sí mismo solo la ocasión sin puntos (T-653). Lo decide el comando, con la fila
 * ya tomada, y no la pantalla con la ocasión que leyó antes (ADR-122). Falla cerrado: quien no
 * llega como ADMIN es líder.
 */
export async function openOccasion(
  ctx: CommandContext,
  id: string,
  opener: OccasionOpener,
): Promise<void> {
  const before = await transition(ctx, id, "OPEN");
  if (!canOpenOccasion({ isAdmin: opener?.isAdmin === true }, before)) {
    throw new DomainError(t("T-653"));
  }
  const rotatingSecret =
    before.requireRotatingCode && !before.rotatingSecret
      ? newRotatingSecret()
      : before.rotatingSecret;
  await ctx.tx
    .update(occasion)
    .set({ status: "OPEN", rotatingSecret, openedAt: new Date() })
    .where(eq(occasion.id, id));
  await ctx.audit({
    action: "occasion.opened",
    entityType: "occasion",
    entityId: id,
    before: { status: before.status },
    after: { status: "OPEN" },
  });
}

/** Cierra el registro; el score congela su denominador en el recompute que sigue. */
export async function closeOccasion(
  ctx: CommandContext,
  id: string,
  now = new Date(),
): Promise<void> {
  const before = await transition(ctx, id, "CLOSED");
  await ctx.tx.update(occasion).set({ status: "CLOSED", closedAt: now }).where(eq(occasion.id, id));
  await ctx.audit({
    action: "occasion.closed",
    entityType: "occasion",
    entityId: id,
    before: { status: before.status },
    after: { status: "CLOSED", closedAt: now.toISOString() },
  });
  await ctx.emit(
    eventOf(occasionClosed, { occasionId: id, termId: before.termId, points: before.points }),
  );
  if (before.points > 0) {
    await ctx.emit(eventOf(scoreRecompute, { occasionId: id }, { dedupeKey: `score:${id}` }));
  }
}

/** Cancela con motivo. Los créditos vivos se revierten en la misma transacción (ver check-ins). */
export async function cancelOccasion(
  ctx: CommandContext,
  id: string,
  reason: string,
): Promise<OccasionRow> {
  const now = new Date();
  const before = await transition(ctx, id, "CANCELLED");
  const cancelReason = requireFound(reason.trim(), t("T-609"), "reason");
  await ctx.tx
    .update(occasion)
    .set({ status: "CANCELLED", cancelReason })
    .where(eq(occasion.id, id));
  await ctx.audit({
    action: "occasion.cancelled",
    entityType: "occasion",
    entityId: id,
    before: { status: before.status },
    after: { status: "CANCELLED", cancelReason, at: now.toISOString() },
  });
  await ctx.emit(
    eventOf(occasionCancelled, {
      occasionId: id,
      termId: before.termId,
      category: before.category,
    }),
  );
  if (isPublishedMatch(before)) {
    await touchSportMatch(ctx, id);
  }
  await settleScheduleConflicts(ctx, `o:${id}`, now);
  return before;
}

export async function setRotatingCode(
  ctx: CommandContext,
  id: string,
  { enabled }: { enabled: boolean },
): Promise<void> {
  const before = await requireRow(ctx.tx.select().from(occasion).where(eq(occasion.id, id)));
  const rotatingSecret = enabled
    ? (before.rotatingSecret ?? newRotatingSecret())
    : before.rotatingSecret;
  await ctx.tx
    .update(occasion)
    .set({ requireRotatingCode: enabled, rotatingSecret })
    .where(eq(occasion.id, id));
  await ctx.audit({
    action: enabled ? "occasion.rotating-code.enabled" : "occasion.rotating-code.disabled",
    entityType: "occasion",
    entityId: id,
    before: { requireRotatingCode: before.requireRotatingCode },
    after: { requireRotatingCode: enabled },
  });
}

/** Un secreto nuevo invalida los códigos anteriores (por ejemplo, si el QR se filtró). */
export async function rotateSecret(ctx: CommandContext, id: string): Promise<void> {
  await requireRow(ctx.tx.select().from(occasion).where(eq(occasion.id, id)));
  await ctx.tx
    .update(occasion)
    .set({ rotatingSecret: newRotatingSecret() })
    .where(eq(occasion.id, id));
  await ctx.audit({
    action: "occasion.rotating-code.rotated",
    entityType: "occasion",
    entityId: id,
  });
}
