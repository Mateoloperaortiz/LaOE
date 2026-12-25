import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireRow, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, type Executor, runCommand } from "@/db/tx";
import {
  assertNotSuspended,
  type BoardDecision,
  currentSeatDeciders,
  listCommitteesByIds,
  notifyApproval,
  readBoardDecision,
  requireApprovalAuthority,
} from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDay, todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  committeeBudget,
  eventApproval,
  eventApprovalEntry,
  eventApprovalStatus,
  eventRiskLevel,
} from "../schema";
import { committeeFinanceUrl, withCommittees } from "./committees";

// Aval de evento (Regl. art. 36 par. 1; Est. art. 23.11 y 36.3; ADR-060, ADR-195, ADR-197): el comité
// lo pide y lo corrige, y la Presidencia lo decide por su cargo, no quien tenga ADMIN. src/app exige
// FINANCE del comité para lo primero; el cargo lo comprueba este archivo.

type EventApprovalRow = typeof eventApproval.$inferSelect;
type EventApprovalEntryRow = typeof eventApprovalEntry.$inferSelect;

export const EVENT_APPROVAL_STATUSES = eventApprovalStatus.enumValues;

/** Semáforo de riesgo reputacional del aval (ADR-197), de menos a más riesgo. */
export const RISK_LEVELS = eventRiskLevel.enumValues;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/**
 * El orden de la lista de avales: primero el rojo, después el amarillo, el verde y los pedidos
 * antes del semáforo; dentro de cada nivel, el evento más cercano.
 */
export function byRisk<T extends { riskLevel: RiskLevel | null; eventOn: string }>(
  a: T,
  b: T,
): number {
  const rank = (level: RiskLevel | null) => (level ? RISK_LEVELS.indexOf(level) : -1);
  return rank(b.riskLevel) - rank(a.riskLevel) || a.eventOn.localeCompare(b.eventOn);
}

const versionFields = {
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(""),
  eventOn: z.iso.date(),
  riskLevel: z.enum(RISK_LEVELS),
  riskJustification: z.string().trim().max(1000).default(""),
};

export const eventApprovalRequestSchema = z.object({
  committeeId: z.string().trim().min(1),
  budgetId: z.string().trim().min(1).optional(),
  editionId: z.string().trim().min(1).optional(),
  ...versionFields,
});

/** Lo que el comité corrige al enviar una versión nueva de un aval devuelto. */
export const eventApprovalVersionSchema = z.object(versionFields);

const eventApprovalReturnSchema = z.object({
  note: z.string().trim().max(1000).default(""),
});

const eventApprovalRiskSchema = z.object({
  riskLevel: z.enum(RISK_LEVELS),
  note: z.string().trim().max(500).default(""),
});

/** El comité de la página desde la que se reenvía (ADR-122). */
interface EventApprovalScope {
  committeeId: string;
}

export interface EventApprovalListRow extends EventApprovalRow {
  committeeName: string;
  committeeSlug: string;
}

export interface EventApprovalDetail extends EventApprovalListRow {
  /** De la más vieja a la más nueva. */
  entries: EventApprovalEntryRow[];
}

/** Por qué no avanza un aval que va y vuelve con comentarios. */
const [
  awaitingNewVersion,
  onlyReturnedResubmits,
  returnNoteRequired,
  riskNoteRequired,
  rejectedKeepsRisk,
  sameRisk,
  riskReasonRequired,
] = tList("T-5113");

export function riskLevelLabel(level: RiskLevel): string {
  return tLabels("T-5102", RISK_LEVELS)[level] ?? level;
}

/** Un aval sirve a un presupuesto si es suyo o de ninguno y el evento cae en su año. */
export function eventFitsBudget(
  event: { budgetId: string | null; eventOn: string },
  budget: { id: string; year: number },
): boolean {
  return (
    (event.budgetId === null || event.budgetId === budget.id) &&
    Number(event.eventOn.slice(0, 4)) === budget.year
  );
}

/** El comité declara por qué ese nivel. */
function assertJustified(input: { riskJustification: string }) {
  if (input.riskJustification.length < 2) {
    throw new DomainError(riskReasonRequired, "riskJustification");
  }
}

async function assertBudgetFits(
  ctx: CommandContext,
  committeeId: string,
  budgetId: string | null,
  eventOn: string,
) {
  if (!budgetId) return;
  const [budget] = await ctx.tx
    .select()
    .from(committeeBudget)
    .where(eq(committeeBudget.id, budgetId));
  if (!budget || budget.committeeId !== committeeId) {
    throw new DomainError(t("T-2294"), "budgetId");
  }
  if (Number(eventOn.slice(0, 4)) !== budget.year) {
    throw new DomainError(t("T-2329", { año: budget.year }), "eventOn");
  }
}

async function lockApproval(ctx: CommandContext, id: string): Promise<EventApprovalRow> {
  return requireRow(
    ctx.tx.select().from(eventApproval).where(eq(eventApproval.id, id)).for("update"),
  );
}

/** La fila tomada, que solo sigue si espera la decisión de la Presidencia. */
async function lockPendingApproval(ctx: CommandContext, id: string): Promise<EventApprovalRow> {
  const row = await lockApproval(ctx, id);
  if (row.status === "RETURNED") {
    throw new DomainError(awaitingNewVersion);
  }
  if (row.status !== "PENDING") {
    throw new DomainError(t("T-2296"));
  }
  return row;
}

/** La versión que envía el comité, en la historia del aval. */
async function recordSubmission(
  ctx: CommandContext,
  approvalId: string,
  version: number,
  input: z.output<typeof eventApprovalVersionSchema>,
): Promise<void> {
  await ctx.tx.insert(eventApprovalEntry).values({
    approvalId,
    version,
    kind: "SUBMITTED",
    title: input.title,
    description: input.description,
    eventOn: input.eventOn,
    riskLevel: input.riskLevel,
    riskJustification: input.riskJustification,
    authorId: ctx.actor.personId,
  });
}

/** El aviso de la Presidencia a quien pidió el aval y a quien envió la última versión. */
async function notifyCommittee(
  ctx: CommandContext,
  row: EventApprovalRow,
  message: { title: string; body: string; dedupeKey: string },
): Promise<void> {
  const [last] = await ctx.tx
    .select({ authorId: eventApprovalEntry.authorId })
    .from(eventApprovalEntry)
    .where(and(eq(eventApprovalEntry.approvalId, row.id), eq(eventApprovalEntry.kind, "SUBMITTED")))
    .orderBy(desc(eventApprovalEntry.version))
    .limit(1);
  const personIds = new Set([row.requestedById, last?.authorId].filter((id) => id != null));
  if (personIds.size === 0) return;
  const url = await committeeFinanceUrl(row.committeeId);
  await notifyApproval(ctx, [...personIds], { ...message, url, tag: `aval-${row.id}` });
}

/** El aviso a la Presidencia de que hay algo que revisar. */
async function notifyPresidency(
  ctx: CommandContext,
  row: { id: string; committeeId: string; title: string; eventOn: string; version: number },
) {
  // Sin Presidencia activa nadie lo recibe y el aval espera.
  const deciders = await currentSeatDeciders("PRESIDENT", new Date(), ctx.tx);
  if (deciders.length === 0) return;
  const [committee] = await listCommitteesByIds([row.committeeId]);
  const [title, body] = tList(row.version === 1 ? "T-5090" : "T-5111");
  await notifyApproval(ctx, deciders, {
    title,
    body: body
      .replace("{comité}", committee?.name ?? "")
      .replace("{evento}", row.title)
      .replace("{fecha}", formatDay(row.eventOn))
      .replace("{versión}", String(row.version)),
    url: `/admin/avales?aval=${row.id}`,
    tag: `aval-${row.id}`,
    dedupeKey:
      row.version === 1 ? `aval-evento:${row.id}` : `aval-evento:${row.id}:v${row.version}`,
  });
}

export function requestEventApprovalAs(
  actor: Actor,
  raw: z.input<typeof eventApprovalRequestSchema>,
): Promise<{ id: string }> {
  return runCommand(actor, async (ctx) => {
    const input = eventApprovalRequestSchema.parse(raw);
    assertJustified(input);
    // La prueba no impide pedirlo; una suspensión vigente sí.
    if (ctx.actor.personId) {
      await assertNotSuspended(ctx.tx, ctx.actor.personId);
    }
    await assertBudgetFits(ctx, input.committeeId, input.budgetId ?? null, input.eventOn);
    const values = {
      ...input,
      budgetId: input.budgetId ?? null,
      editionId: input.editionId ?? null,
      requestedById: ctx.actor.personId,
    };
    const row = await writtenRow(
      ctx.tx.insert(eventApproval).values(values).returning({ id: eventApproval.id }),
    );
    await recordSubmission(ctx, row.id, 1, input);
    await ctx.audit({
      action: "event-approval.requested",
      entityType: "event_approval",
      entityId: row.id,
      after: values,
    });
    await notifyPresidency(ctx, { ...values, id: row.id, version: 1 });
    return row;
  });
}

/**
 * La Presidencia devuelve un aval pendiente con comentarios. Devolver no decide: el aval queda
 * abierto hasta que el comité envíe la versión nueva.
 */
export function returnEventApprovalAs(
  actor: Actor,
  id: string,
  raw: z.input<typeof eventApprovalReturnSchema>,
  now = new Date(),
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const input = eventApprovalReturnSchema.parse(raw);
    await requireApprovalAuthority(ctx, "PRESIDENT", now);
    if (input.note.length < 2) {
      throw new DomainError(returnNoteRequired, "note");
    }
    const row = await lockPendingApproval(ctx, id);
    await ctx.tx.update(eventApproval).set({ status: "RETURNED" }).where(eq(eventApproval.id, id));
    await ctx.tx.insert(eventApprovalEntry).values({
      approvalId: id,
      version: row.version,
      kind: "RETURNED",
      note: input.note,
      authorId: ctx.actor.personId,
    });
    await ctx.audit({
      action: "event-approval.returned",
      entityType: "event_approval",
      entityId: id,
      before: { status: row.status, version: row.version },
      after: { status: "RETURNED", note: input.note },
    });
    const [title, body] = tList("T-5110");
    await notifyCommittee(ctx, row, {
      title,
      body: body.replace("{evento}", row.title).replace("{comentarios}", input.note),
      dedupeKey: `aval-evento-devuelto:${id}:v${row.version}`,
    });
  });
}

/** El comité corrige un aval devuelto y lo envía otra vez como una versión nueva. */
export function resubmitEventApprovalAs(
  actor: Actor,
  id: string,
  raw: z.input<typeof eventApprovalVersionSchema>,
  scope: EventApprovalScope,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const input = eventApprovalVersionSchema.parse(raw);
    assertJustified(input);
    if (ctx.actor.personId) {
      await assertNotSuspended(ctx.tx, ctx.actor.personId);
    }
    const row = await lockApproval(ctx, id);
    if (row.committeeId !== scope.committeeId) {
      throw new DomainError(t("T-032"));
    }
    if (row.status !== "RETURNED") {
      throw new DomainError(onlyReturnedResubmits);
    }
    await assertBudgetFits(ctx, row.committeeId, row.budgetId, input.eventOn);
    const version = row.version + 1;
    const values = {
      status: "PENDING" as const,
      version,
      ...input,
    };
    await ctx.tx.update(eventApproval).set(values).where(eq(eventApproval.id, id));
    await recordSubmission(ctx, id, version, input);
    await ctx.audit({
      action: "event-approval.resubmitted",
      entityType: "event_approval",
      entityId: id,
      before: {
        version: row.version,
        title: row.title,
        description: row.description,
        eventOn: row.eventOn,
        riskLevel: row.riskLevel,
        riskJustification: row.riskJustification,
      },
      after: values,
    });
    await notifyPresidency(ctx, { ...values, id, committeeId: row.committeeId });
  });
}

/**
 * La Presidencia cambia el semáforo y dice por qué. Vale mientras el aval está abierto y también
 * aprobado, porque acompaña la ejecución; un aval rechazado ya no cambia.
 */
export function changeEventApprovalRiskAs(
  actor: Actor,
  id: string,
  raw: z.input<typeof eventApprovalRiskSchema>,
  now = new Date(),
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const input = eventApprovalRiskSchema.parse(raw);
    await requireApprovalAuthority(ctx, "PRESIDENT", now);
    if (input.note.length < 2) {
      throw new DomainError(riskNoteRequired, "note");
    }
    const row = await lockApproval(ctx, id);
    if (row.status === "REJECTED") {
      throw new DomainError(rejectedKeepsRisk);
    }
    if (row.riskLevel === input.riskLevel) {
      throw new DomainError(sameRisk, "riskLevel");
    }
    await ctx.tx
      .update(eventApproval)
      .set({ riskLevel: input.riskLevel })
      .where(eq(eventApproval.id, id));
    await ctx.tx.insert(eventApprovalEntry).values({
      approvalId: id,
      version: row.version,
      kind: "RISK_CHANGED",
      riskLevel: input.riskLevel,
      note: input.note,
      authorId: ctx.actor.personId,
    });
    await ctx.audit({
      action: "event-approval.risk-changed",
      entityType: "event_approval",
      entityId: id,
      before: { riskLevel: row.riskLevel },
      after: { riskLevel: input.riskLevel, note: input.note },
    });
    const [title, body] = tList("T-5112");
    await notifyCommittee(ctx, row, {
      title,
      body: body
        .replace("{nivel}", riskLevelLabel(input.riskLevel).toLowerCase())
        .replace("{evento}", row.title)
        .replace("{motivo}", input.note),
      dedupeKey: `aval-evento-semaforo:${id}:${now.getTime()}`,
    });
  });
}

/**
 * La Presidencia decide una sola vez; una decisión distinta exige un aval nuevo. Decide los de todos
 * los comités, así que el alcance no es la página sino el cargo, que se comprueba aquí (ADR-072).
 */
export function decideEventApprovalAs(
  actor: Actor,
  id: string,
  raw: BoardDecision,
  now = new Date(),
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    await requireApprovalAuthority(ctx, "PRESIDENT", now);
    const input = readBoardDecision(raw);
    const row = await lockPendingApproval(ctx, id);
    if (input.decision === "APPROVED" && row.eventOn <= todayKey(now)) {
      throw new DomainError(t("T-2330"));
    }
    await ctx.tx
      .update(eventApproval)
      .set({
        status: input.decision,
        decisionNote: input.note,
        decidedById: ctx.actor.personId,
        decidedAt: now,
      })
      .where(eq(eventApproval.id, id));
    await ctx.audit({
      action: "event-approval.decided",
      entityType: "event_approval",
      entityId: id,
      before: { status: row.status },
      after: { status: input.decision, note: input.note },
    });
    const [title, approved, rejected] = tList("T-5091");
    await notifyCommittee(ctx, row, {
      title,
      body: (input.decision === "APPROVED" ? approved : rejected)
        .replace("{evento}", row.title)
        .replace("{motivo}", input.note),
      dedupeKey: `aval-evento-decidido:${row.id}`,
    });
  });
}

export async function listEventApprovals(params: {
  committeeId?: string | undefined;
  status?: string | undefined;
}): Promise<EventApprovalListRow[]> {
  const status = EVENT_APPROVAL_STATUSES.find((value) => value === params.status);
  const rows = await getDb()
    .select()
    .from(eventApproval)
    .where(
      and(
        params.committeeId ? eq(eventApproval.committeeId, params.committeeId) : undefined,
        status && eq(eventApproval.status, status),
      ),
    )
    .orderBy(desc(eventApproval.requestedAt));
  return withCommittees(rows);
}

/** Un aval con su historia, para su ficha y para imprimirlo; null si no existe. */
export async function getEventApprovalDetail(id: string): Promise<EventApprovalDetail | null> {
  const db = getDb();
  const [row] = await db.select().from(eventApproval).where(eq(eventApproval.id, id));
  if (!row) return null;
  const entries = await db
    .select()
    .from(eventApprovalEntry)
    .where(eq(eventApprovalEntry.approvalId, id))
    .orderBy(asc(eventApprovalEntry.createdAt), asc(eventApprovalEntry.version));
  const [listed] = await withCommittees([row]);
  return listed ? { ...listed, entries } : null;
}

export function eventApprovalStatusLabel(status: EventApprovalRow["status"]): string {
  return tLabels("T-2300", EVENT_APPROVAL_STATUSES)[status] ?? status;
}

/** Referencia mínima para el préstamo de materiales del mismo evento. */
export async function approvedEventForCommittee(
  id: string,
  committeeId: string,
  exec: Executor = getDb(),
) {
  const [row] = await exec
    .select({ id: eventApproval.id, title: eventApproval.title, eventOn: eventApproval.eventOn })
    .from(eventApproval)
    .where(
      and(
        eq(eventApproval.id, id),
        eq(eventApproval.committeeId, committeeId),
        eq(eventApproval.status, "APPROVED"),
      ),
    );
  return row ?? null;
}
