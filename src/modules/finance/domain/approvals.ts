import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { CommandContext, Executor } from "@/db/tx";
import { notificationRequested } from "@/domain-events/comms";
import { eventOf } from "@/domain-events/define";
import {
  APPOINTMENT_KINDS,
  assertNotSuspended,
  currentSeatAuthority,
  listCommitteesByIds,
  seatDeciders,
} from "@/modules/people";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { committeeBudget, eventApproval, eventApprovalEntry } from "../schema";
import { APPROVAL_STATUSES, RISK_LEVELS, type RiskLevel } from "./budget-pure";
import { withCommittees } from "./with-committees";

// Aval de evento (Regl. art. 36 par. 1; Est. art. 23.11 y 36.3; ADR-060, ADR-195, ADR-197): el comité
// lo pide y lo corrige, y la Presidencia lo decide por su cargo, no quien tenga ADMIN.

type EventApprovalRow = typeof eventApproval.$inferSelect;
type EventApprovalEntryRow = typeof eventApprovalEntry.$inferSelect;

const versionFields = {
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(""),
  eventOn: z.iso.date(),
  riskLevel: z.enum(RISK_LEVELS),
  riskJustification: z.string().trim().max(1000).default(""),
};

export const approvalRequestSchema = z.object({
  committeeId: z.string().trim().min(1),
  budgetId: z.string().trim().min(1).optional(),
  editionId: z.string().trim().min(1).optional(),
  ...versionFields,
});

export type ApprovalRequestInput = z.input<typeof approvalRequestSchema>;

/** Lo que el comité corrige al enviar una versión nueva de un aval devuelto. */
export const approvalVersionSchema = z.object(versionFields);

export type ApprovalVersionInput = z.input<typeof approvalVersionSchema>;

const approvalDecisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().max(500).default(""),
});

export type ApprovalDecisionInput = z.input<typeof approvalDecisionSchema>;

const approvalReturnSchema = z.object({
  note: z.string().trim().max(1000).default(""),
});

export type ApprovalReturnInput = z.input<typeof approvalReturnSchema>;

const approvalRiskSchema = z.object({
  riskLevel: z.enum(RISK_LEVELS),
  note: z.string().trim().max(500).default(""),
});

export type ApprovalRiskInput = z.input<typeof approvalRiskSchema>;

/** El comité de la página desde la que se reenvía (ADR-122). */
export interface ApprovalScope {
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

const civilDate = (day: string) => formatDate(new Date(`${day}T12:00:00Z`));
const guard = (index: number) => tList("T-5113")[index] ?? "";

export function riskLevelLabel(level: RiskLevel): string {
  return tLabels("T-5102", RISK_LEVELS)[level] ?? level;
}

/** El comité declara por qué ese nivel. */
function assertJustified(input: { riskJustification: string }) {
  if (input.riskJustification.length < 2) {
    throw new DomainError(guard(6), "riskJustification");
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

/** Solo la Presidencia titular decide, devuelve y cambia el semáforo (ADR-195). */
async function assertPresidency(ctx: CommandContext, now: Date) {
  const authority = ctx.actor.personId
    ? await currentSeatAuthority(ctx.actor.personId, "PRESIDENT", ctx.tx, now)
    : null;
  if (authority !== "HOLDER") {
    throw new DomainError(t("T-5088", { cargo: tLabels("T-444", APPOINTMENT_KINDS).PRESIDENT }));
  }
}

async function lockApproval(ctx: CommandContext, id: string): Promise<EventApprovalRow> {
  const [row] = await ctx.tx
    .select()
    .from(eventApproval)
    .where(eq(eventApproval.id, id))
    .for("update");
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  return row;
}

/** La fila tomada, que solo sigue si espera la decisión de la Presidencia. */
async function lockPendingApproval(ctx: CommandContext, id: string): Promise<EventApprovalRow> {
  const row = await lockApproval(ctx, id);
  if (row.status === "RETURNED") {
    throw new DomainError(guard(0));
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
  input: z.output<typeof approvalVersionSchema>,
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
  const [committee] = await listCommitteesByIds([row.committeeId]);
  await ctx.emit(
    eventOf(notificationRequested, {
      kind: "TRANSACTIONAL",
      recipients: [...personIds].map((personId) => ({ personId })),
      ...message,
      url: committee ? `/admin/comites/${committee.slug}?area=finanzas` : "/admin",
      tag: `aval-${row.id}`,
    }),
  );
}

/** El aviso a la Presidencia de que hay algo que revisar. */
async function notifyPresidency(
  ctx: CommandContext,
  row: { id: string; committeeId: string; title: string; eventOn: string; version: number },
) {
  const term = await getCurrentTerm();
  // Sin Presidencia activa nadie lo recibe y el aval espera.
  const deciders = term ? await seatDeciders("PRESIDENT", term.id, ctx.tx) : [];
  if (deciders.length === 0) return;
  const [committee] = await listCommitteesByIds([row.committeeId]);
  const [title, body] = tList(row.version === 1 ? "T-5090" : "T-5111");
  await ctx.emit(
    eventOf(notificationRequested, {
      kind: "TRANSACTIONAL",
      recipients: deciders.map((personId) => ({ personId })),
      title,
      body: body
        .replace("{comité}", committee?.name ?? "")
        .replace("{evento}", row.title)
        .replace("{fecha}", civilDate(row.eventOn))
        .replace("{versión}", String(row.version)),
      url: `/admin/avales?aval=${row.id}`,
      tag: `aval-${row.id}`,
      dedupeKey:
        row.version === 1 ? `aval-evento:${row.id}` : `aval-evento:${row.id}:v${row.version}`,
    }),
  );
}

export async function requestEventApproval(
  ctx: CommandContext,
  raw: ApprovalRequestInput,
): Promise<{ id: string }> {
  const input = approvalRequestSchema.parse(raw);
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
  const [row] = await ctx.tx
    .insert(eventApproval)
    .values(values)
    .returning({ id: eventApproval.id });
  if (!row) {
    throw new Error("No se pudo pedir el aval");
  }
  await recordSubmission(ctx, row.id, 1, input);
  await ctx.audit({
    action: "event-approval.requested",
    entityType: "event_approval",
    entityId: row.id,
    after: values,
  });
  await notifyPresidency(ctx, { ...values, id: row.id, version: 1 });
  return row;
}

/**
 * La Presidencia devuelve un aval pendiente con comentarios. Devolver no decide: el aval queda
 * abierto hasta que el comité envíe la versión nueva.
 */
export async function returnEventApproval(
  ctx: CommandContext,
  id: string,
  raw: ApprovalReturnInput,
  now = new Date(),
): Promise<void> {
  const input = approvalReturnSchema.parse(raw);
  await assertPresidency(ctx, now);
  if (input.note.length < 2) {
    throw new DomainError(guard(2), "note");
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
}

/** El comité corrige un aval devuelto y lo envía otra vez como una versión nueva. */
export async function resubmitEventApproval(
  ctx: CommandContext,
  id: string,
  raw: ApprovalVersionInput,
  scope: ApprovalScope,
): Promise<void> {
  const input = approvalVersionSchema.parse(raw);
  assertJustified(input);
  if (ctx.actor.personId) {
    await assertNotSuspended(ctx.tx, ctx.actor.personId);
  }
  const row = await lockApproval(ctx, id);
  if (row.committeeId !== scope.committeeId) {
    throw new DomainError(t("T-032"));
  }
  if (row.status !== "RETURNED") {
    throw new DomainError(guard(1));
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
}

/**
 * La Presidencia cambia el semáforo y dice por qué. Vale mientras el aval está abierto y también
 * aprobado, porque acompaña la ejecución; un aval rechazado ya no cambia.
 */
export async function changeEventApprovalRisk(
  ctx: CommandContext,
  id: string,
  raw: ApprovalRiskInput,
  now = new Date(),
): Promise<void> {
  const input = approvalRiskSchema.parse(raw);
  await assertPresidency(ctx, now);
  if (input.note.length < 2) {
    throw new DomainError(guard(3), "note");
  }
  const row = await lockApproval(ctx, id);
  if (row.status === "REJECTED") {
    throw new DomainError(guard(4));
  }
  if (row.riskLevel === input.riskLevel) {
    throw new DomainError(guard(5), "riskLevel");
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
}

/**
 * La Presidencia decide una sola vez; una decisión distinta exige un aval nuevo. Decide los de todos
 * los comités, así que el alcance no es la página sino el cargo, que se comprueba aquí (ADR-072).
 */
export async function decideEventApproval(
  ctx: CommandContext,
  id: string,
  raw: ApprovalDecisionInput,
  now = new Date(),
): Promise<void> {
  const input = approvalDecisionSchema.parse(raw);
  await assertPresidency(ctx, now);
  if (input.decision === "REJECTED" && input.note.length < 2) {
    throw new DomainError(t("T-5087"), "note");
  }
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
}

export async function listEventApprovals(params: {
  committeeId?: string | undefined;
  status?: string | undefined;
}): Promise<EventApprovalListRow[]> {
  const conditions = [];
  if (params.committeeId) {
    conditions.push(eq(eventApproval.committeeId, params.committeeId));
  }
  if (params.status && (APPROVAL_STATUSES as readonly string[]).includes(params.status)) {
    conditions.push(eq(eventApproval.status, params.status as EventApprovalRow["status"]));
  }
  const rows = await getDb()
    .select()
    .from(eventApproval)
    .where(and(...conditions))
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

export function approvalStatusLabel(status: EventApprovalRow["status"]): string {
  return tLabels("T-2300", APPROVAL_STATUSES)[status] ?? status;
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
