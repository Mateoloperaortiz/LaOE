import { and, desc, eq, gte, inArray, isNull, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { CommandContext, Executor } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { sanctionRecorded, sanctionRevoked } from "@/domain-events/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { committee, committeeMembership, membership, person, sanction } from "../schema";
import {
  type BoardDecision,
  notifyApproval,
  readBoardDecision,
  requireApprovalAuthority,
} from "./board-approval";
import { seatDeciders } from "./board-seats";
import { getPeopleByIds } from "./people-reads";
import {
  COMMITTEE_SANCTION_KINDS,
  deriveDates,
  expulsionWarning,
  hasOfficeBan,
  SANCTION_KINDS,
  type SanctionKind,
  type SanctionScope,
  type SanctionState,
  sanctionState,
  suspendedUntil,
} from "./sanction-pure";

// Faltas y sanciones (Regl. cap. 9 y Anexo 1; ADR-060; ADR-196): la dirección de un comité anota la
// falta, que queda por avalar (Regl. art. 70 par. 2); la VP de Gestión Humana registra por su cargo
// cualquier sanción, que vale de una vez, avala, rechaza y anula. `sanction.recorded` sale cuando la
// sanción toma efecto, y las lecturas de efectos solo cuentan lo avalado.

type SanctionRecord = typeof sanction.$inferSelect;

export const sanctionInputSchema = z.object({
  termId: z.string().trim().min(1),
  kind: z.enum(SANCTION_KINDS),
  /** Los hechos y los descargos (Regl. art. 56 y 57): mínimo una frase. */
  cause: z.string().trim().min(5).max(1000),
  reference: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .default(null)
    .transform((value) => value || null),
  occurredOn: z.iso.date(),
  /** Solo para SUSPENSION: hasta cuándo, dentro del mes siguiente (Regl. art. 59). */
  suspendedUntil: z.iso
    .date()
    .nullable()
    .default(null)
    .transform((value) => value || null),
  committeeId: z
    .string()
    .trim()
    .nullable()
    .default(null)
    .transform((value) => value || null),
});

export type SanctionInput = z.input<typeof sanctionInputSchema>;

/** Los estados de una sanción en el orden de T-2243. */
const SANCTION_STATES = [
  "LIVE",
  "EXPIRED",
  "REVOKED",
  "PENDING",
  "REJECTED",
] as const satisfies readonly SanctionState[];

async function personName(exec: Executor, personId: string): Promise<string> {
  const [row] = await exec
    .select({ fullName: person.fullName })
    .from(person)
    .where(eq(person.id, personId));
  return row?.fullName ?? "";
}

export function sanctionKindLabel(kind: SanctionKind): string {
  return tLabels("T-2229", SANCTION_KINDS)[kind] ?? kind;
}

export interface SanctionView extends SanctionRecord {
  kindLabel: string;
  committeeName: string | null;
  state: SanctionState;
  stateLabel: string;
}

function toView(row: SanctionRecord, committeeName: string | null, onKey: string): SanctionView {
  const state = sanctionState(row, onKey);
  return {
    ...row,
    kindLabel: sanctionKindLabel(row.kind),
    committeeName,
    state,
    stateLabel: tLabels("T-2243", SANCTION_STATES)[state] ?? state,
  };
}

type CommitteeSanctionScope = Extract<SanctionScope, { by: "COMMITTEE" }>;

/**
 * Lo que la dirección de un comité puede sancionar: a un miembro vivo de su comité en ese término,
 * que si es ajeno se trata como inexistente, y con un tipo de los suyos.
 */
async function assertCommitteeScope(
  exec: Executor,
  personId: string,
  kind: SanctionKind,
  scope: CommitteeSanctionScope,
): Promise<void> {
  const [own] = await exec
    .select({ id: committeeMembership.id })
    .from(committeeMembership)
    .where(
      and(
        eq(committeeMembership.personId, personId),
        eq(committeeMembership.committeeId, scope.committeeId),
        eq(committeeMembership.termId, scope.termId),
        isNull(committeeMembership.leftAt),
      ),
    );
  if (!own) {
    throw new DomainError(t("T-032"));
  }
  if (!COMMITTEE_SANCTION_KINDS.includes(kind)) {
    throw new DomainError(t("T-260"), "kind");
  }
}

/** Desde dónde llega el pedido, sin confiar en el tipo: lo que no se reconoce se rechaza. */
function scopeOrigin(scope: SanctionScope): unknown {
  return (scope as { by?: unknown } | undefined)?.by;
}

type SanctionDates = Exclude<ReturnType<typeof deriveDates>, { error: string }>;

async function emitSanctionRecorded(
  ctx: CommandContext,
  row: SanctionRecord,
  dates: SanctionDates,
): Promise<void> {
  await ctx.emit(
    eventOf(sanctionRecorded, {
      actorId: ctx.actor.personId,
      personId: row.personId,
      sanctionId: row.id,
      termId: row.termId,
      committeeId: row.committeeId,
      kind: row.kind,
      cause: row.cause,
      occurredOn: row.occurredOn,
      suspendedUntil: dates.suspendedUntil,
      expiresOn: dates.expiresOn,
    }),
  );
}

/** Le avisa a quien decide por la VP de GH que tiene una falta por avalar. */
async function notifyPendingSanction(
  ctx: CommandContext,
  row: SanctionRecord,
  now: Date,
): Promise<void> {
  const term = await getCurrentTerm(now, ctx.tx);
  const deciders = term ? await seatDeciders("VP_GH", term.id, ctx.tx) : [];
  if (deciders.length === 0) {
    return;
  }
  const [from] = row.committeeId
    ? await ctx.tx
        .select({ name: committee.name })
        .from(committee)
        .where(eq(committee.id, row.committeeId))
    : [];
  const [title, body] = tList("T-5093");
  await notifyApproval(ctx, deciders, {
    title,
    body: body
      .replace("{comité}", from?.name ?? "")
      .replace("{persona}", await personName(ctx.tx, row.personId))
      .replace("{tipo}", sanctionKindLabel(row.kind).toLowerCase()),
    url: `/admin/avales?falta=${row.id}`,
    tag: `falta-${row.id}`,
    dedupeKey: `falta-por-avalar:${row.id}`,
  });
}

/**
 * Registra una sanción sobre una membresía viva y deriva sus fechas. Desde un comité queda a nombre de
 * ese comité y de ese término, traiga lo que traiga la entrada, y por avalar. Desde Gestión Humana
 * queda avalada al registrarse, de cualquier tipo y comité.
 */
export async function recordSanction(
  ctx: CommandContext,
  personId: string,
  raw: SanctionInput,
  scope: SanctionScope,
  now = new Date(),
): Promise<{ id: string }> {
  const by = scopeOrigin(scope);
  if (by !== "GH" && by !== "COMMITTEE") {
    throw new DomainError(t("T-032"));
  }
  const parsed = sanctionInputSchema.parse(raw);
  const input =
    scope.by === "COMMITTEE"
      ? { ...parsed, termId: scope.termId, committeeId: scope.committeeId }
      : parsed;
  const authority = scope.by === "GH" ? await requireApprovalAuthority(ctx, "VP_GH", now) : null;
  if (scope.by === "COMMITTEE") {
    await assertCommitteeScope(ctx.tx, personId, input.kind, scope);
  }
  const [current] = await ctx.tx
    .select({ status: membership.status })
    .from(membership)
    .where(eq(membership.personId, personId));
  if (!current) {
    throw new DomainError(t("T-032"));
  }
  if (current.status === "INACTIVE") {
    throw new DomainError(t("T-2244"));
  }
  const dates = deriveDates(input.kind, input.occurredOn, input.suspendedUntil);
  if ("error" in dates) {
    throw new DomainError(t(dates.error), "suspendedUntil");
  }
  const decided = authority
    ? {
        status: "APPROVED" as const,
        decidedAt: now,
        decidedById: ctx.actor.personId,
        decidedAs: authority,
      }
    : { status: "PENDING" as const };
  const [created] = await ctx.tx
    .insert(sanction)
    .values({
      personId,
      termId: input.termId,
      committeeId: input.committeeId,
      kind: input.kind,
      cause: input.cause,
      reference: input.reference,
      occurredOn: input.occurredOn,
      suspendedFrom: dates.suspendedFrom,
      suspendedUntil: dates.suspendedUntil,
      expiresOn: dates.expiresOn,
      issuedById: ctx.actor.personId,
      ...decided,
    })
    .returning();
  if (!created) {
    throw new Error("No se pudo registrar la sanción");
  }
  await ctx.audit({
    action: "sanction.recorded",
    entityType: "sanction",
    entityId: created.id,
    after: { personId, ...input, ...dates, status: decided.status },
  });
  if (authority) {
    await emitSanctionRecorded(ctx, created, dates);
  } else {
    await notifyPendingSanction(ctx, created, now);
  }
  return { id: created.id };
}

/**
 * El aval de la VP de Gestión Humana a una falta por avalar: una sola vez. Al avalarla, la
 * suspensión y el año de vigencia empiezan ese día, y la sanción toma efecto; rechazarla exige el
 * motivo. Quien la anotó recibe un aviso en los dos casos.
 */
export async function decideSanction(
  ctx: CommandContext,
  sanctionId: string,
  raw: BoardDecision,
  now = new Date(),
): Promise<void> {
  const authority = await requireApprovalAuthority(ctx, "VP_GH", now);
  const input = readBoardDecision(raw);
  const [row] = await ctx.tx
    .select()
    .from(sanction)
    .where(eq(sanction.id, sanctionId))
    .for("update");
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  if (row.status !== "PENDING") {
    throw new DomainError(t("T-2296"));
  }
  const dates =
    input.decision === "APPROVED" ? deriveDates(row.kind, todayKey(now), row.suspendedUntil) : null;
  if (dates && "error" in dates) {
    throw new DomainError(t(dates.error));
  }
  await ctx.tx
    .update(sanction)
    .set({
      status: input.decision,
      decidedAt: now,
      decidedById: ctx.actor.personId,
      decidedAs: authority,
      decisionNote: input.note,
      ...dates,
    })
    .where(eq(sanction.id, sanctionId));
  await ctx.audit({
    action: "sanction.decided",
    entityType: "sanction",
    entityId: sanctionId,
    before: { status: row.status },
    after: { status: input.decision, note: input.note, as: authority, ...dates },
  });
  if (dates) {
    await emitSanctionRecorded(ctx, row, dates);
  }
  if (row.issuedById) {
    const [title, approved, rejected] = tList("T-5094");
    await notifyApproval(ctx, [row.issuedById], {
      title,
      body: (input.decision === "APPROVED" ? approved : rejected)
        .replace("{persona}", await personName(ctx.tx, row.personId))
        .replace("{motivo}", input.note),
      url: "/admin/mesa",
      tag: `falta-${sanctionId}`,
      dedupeKey: `falta-decidida:${sanctionId}`,
    });
  }
}

/**
 * Anula una sanción avalada (descargos o revisión de la junta, Regl. art. 57 par. 1); idempotente.
 * Anula quien decide por la VP de Gestión Humana (ADR-116), y una sanción que no es de esa persona se
 * trata como inexistente (ADR-114). Una falta por avalar no se anula: se rechaza.
 */
export async function revokeSanction(
  ctx: CommandContext,
  personId: string,
  sanctionId: string,
  reason: string,
  scope: SanctionScope,
): Promise<void> {
  // El alcance de un comité y uno que no se reconoce responden igual, antes de leer nada.
  if (scopeOrigin(scope) !== "GH") {
    throw new DomainError(t("T-032"));
  }
  await requireApprovalAuthority(ctx, "VP_GH", new Date());
  // Sin una persona que se reconozca no se busca: nunca cae en «la sanción de cualquiera».
  if (typeof personId !== "string" || personId.length === 0) {
    throw new DomainError(t("T-032"));
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 2) {
    throw new DomainError(t("T-1003"), "reason");
  }
  const own = and(eq(sanction.id, sanctionId), eq(sanction.personId, personId));
  const [row] = await ctx.tx.select().from(sanction).where(own).for("update");
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  if (row.revokedAt) {
    return;
  }
  if (row.status !== "APPROVED") {
    throw new DomainError(t("T-032"));
  }
  const now = new Date();
  await ctx.tx
    .update(sanction)
    .set({ revokedAt: now, revokedById: ctx.actor.personId, revokeReason: cleanReason })
    .where(own);
  await ctx.audit({
    action: "sanction.revoked",
    entityType: "sanction",
    entityId: sanctionId,
    before: { revokedAt: null },
    after: { revokedAt: now.toISOString(), reason: cleanReason },
  });
  await ctx.emit(
    eventOf(sanctionRevoked, {
      actorId: ctx.actor.personId,
      personId: row.personId,
      sanctionId,
      termId: row.termId,
      kind: row.kind,
      reason: cleanReason,
    }),
  );
}

// Lecturas.

function selectSanctions(where: SQL) {
  return getDb()
    .select({ row: sanction, committeeName: committee.name })
    .from(sanction)
    .leftJoin(committee, eq(committee.id, sanction.committeeId))
    .where(where);
}

const newestFirst = [desc(sanction.occurredOn), desc(sanction.createdAt)];

/** Todas las sanciones de una persona, de la más reciente a la más vieja, con su estado a hoy. */
export async function listSanctionsForPerson(
  personId: string,
  now = new Date(),
): Promise<SanctionView[]> {
  const onKey = todayKey(now);
  const rows = await selectSanctions(eq(sanction.personId, personId)).orderBy(...newestFirst);
  return rows.map((item) => toView(item.row, item.committeeName, onKey));
}

/** Las sanciones avaladas, sin anular y sin vencer a ese día, por persona. */
export async function liveSanctions(
  onKey: string,
  personIds: string[] | undefined,
  exec: Executor,
): Promise<Map<string, SanctionRecord[]>> {
  if (personIds && personIds.length === 0) {
    return new Map();
  }
  const rows = await exec
    .select()
    .from(sanction)
    .where(
      and(
        eq(sanction.status, "APPROVED"),
        isNull(sanction.revokedAt),
        gte(sanction.expiresOn, onKey),
        personIds ? inArray(sanction.personId, personIds) : undefined,
      ),
    );
  const map = new Map<string, SanctionRecord[]>();
  for (const row of rows) {
    map.set(row.personId, [...(map.get(row.personId) ?? []), row]);
  }
  return map;
}

interface SanctionStateView {
  /** Derechos y beneficios suspendidos hasta ese día (YYYY-MM-DD), o nulo. */
  suspendedUntil: string | null;
  officeBan: boolean;
  expulsionWarning: boolean;
}

/** Qué efectos tiene hoy la persona: suspensión de beneficios, inhabilidad y advertencia de expulsión. */
export async function sanctionStateFor(
  personId: string,
  now = new Date(),
  exec: Executor = getDb(),
): Promise<SanctionStateView> {
  const onKey = todayKey(now);
  const items = (await liveSanctions(onKey, [personId], exec)).get(personId) ?? [];
  return {
    suspendedUntil: suspendedUntil(items, onKey),
    officeBan: hasOfficeBan(items, onKey),
    expulsionWarning: expulsionWarning(items, onKey),
  };
}

/** Quiénes llegan a un día (el cierre del término) con falta grave más otra sanción viva. */
export async function listExpulsionWarnings(
  onKey: string,
  personIds?: string[],
  exec: Executor = getDb(),
): Promise<Set<string>> {
  const live = [...(await liveSanctions(onKey, personIds, exec))];
  return new Set(
    live.filter(([, items]) => expulsionWarning(items, onKey)).map(([personId]) => personId),
  );
}

interface SanctionListRow extends SanctionView {
  personName: string;
  issuedByName: string | null;
}

async function withNames(
  rows: Array<{ row: SanctionRecord; committeeName: string | null }>,
  onKey: string,
): Promise<SanctionListRow[]> {
  const names = await getPeopleByIds([
    ...new Set(
      rows.flatMap(({ row }) => [row.personId, ...(row.issuedById ? [row.issuedById] : [])]),
    ),
  ]);
  return rows.map(({ row, committeeName }) => ({
    ...toView(row, committeeName, onKey),
    personName: names.get(row.personId)?.fullName ?? "",
    issuedByName: names.get(row.issuedById ?? "")?.fullName ?? null,
  }));
}

/** Las faltas por avalar, de la más vieja a la más nueva: lo que le toca a la VP de GH. */
export async function listPendingSanctions(now = new Date()): Promise<SanctionListRow[]> {
  const rows = await selectSanctions(eq(sanction.status, "PENDING")).orderBy(sanction.createdAt);
  return withNames(rows, todayKey(now));
}

/** Las sanciones de un término, de la más reciente a la más vieja, con su estado a hoy. */
export async function listSanctionsOfTerm(
  termId: string,
  now = new Date(),
): Promise<SanctionListRow[]> {
  const rows = await selectSanctions(eq(sanction.termId, termId)).orderBy(...newestFirst);
  return withNames(rows, todayKey(now));
}
