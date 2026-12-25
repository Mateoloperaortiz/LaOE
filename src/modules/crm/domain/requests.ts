import { eq } from "drizzle-orm";
import type { z } from "zod";
import { isUniqueViolation } from "@/db/errors";
import { requireFound, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { requestCreated, requestDecided, requestWithdrawn } from "@/domain-events/crm";
import { eventOf } from "@/domain-events/define";
import {
  canRequestExcuse,
  excuseCheckIn,
  findCheckIn,
  type GamificationSettings,
  loadGamificationSettings,
} from "@/modules/participation";
import {
  changeMembershipStatus,
  endMembership,
  getCurrentMembership,
  getCurrentMembershipForUpdate,
  getMembershipRef,
  getPersonRecord,
  leaveUntilError,
  leaveWindow,
  listCommitteesByIds,
  setCommitteeMemberships,
} from "@/modules/people";
import { requireConfig, requirePrivacyPolicyVersion } from "@/modules/system";
import { ensureNextTerm, getCurrentTerm, type TermRow } from "@/modules/terms";
import { type CopyCode, t } from "@/shared/copy";
import { addBusinessDays, formatDay, todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { request } from "../schema";
import {
  excuseCauseLabel,
  findOccasion,
  getRequest,
  type RequestRecord,
  type RequestView,
  requestKindLabel,
} from "./request-reads";
import {
  EXCUSE_BUSINESS_DAYS,
  type ExcusePayload,
  type LeavePayload,
  REQUEST_PAYLOAD_SCHEMAS,
  type RequestKind,
  resultingCommittees,
  type TransferPayload,
} from "./requests-pure";
import { completeTask, openTaskForReason } from "./tasks";

// Solicitudes del miembro (ADR-031, ADR-037): nada cambia hasta que GH aprueba; aprobar ejecuta en
// la misma transacción el comando de `people` que haría a mano; rechazar exige motivo; la persona
// puede retirar una pendiente. Una pendiente por persona y tipo.

/** Hasta cuándo se presenta la excusa de una ocasión: tres días hábiles después (Anexo 1, par. 1). */
export function excuseDeadline(startsAt: Date): Date {
  return addBusinessDays(startsAt, EXCUSE_BUSINESS_DAYS);
}

function isPastDeadline(row: RequestRecord, occasion: { startsAt: Date }): boolean {
  return row.createdAt > excuseDeadline(occasion.startsAt);
}

async function committeeLimits(): Promise<{ min: number; max: number }> {
  const [min, max] = await Promise.all([
    requireConfig("committees.min"),
    requireConfig("committees.max"),
  ]);
  return { min, max };
}

/** El contenido ya validado de una solicitud nueva, con su tipo. */
type SubmittedRequest = {
  [K in RequestKind]: { kind: K; payload: z.infer<(typeof REQUEST_PAYLOAD_SCHEMAS)[K]> };
}[RequestKind];

function parseSubmitted(kind: RequestKind, raw: unknown): SubmittedRequest {
  const parsed = REQUEST_PAYLOAD_SCHEMAS[kind].safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const code = issue?.message.startsWith("T-") ? (issue.message as CopyCode) : "T-880";
    throw new DomainError(t(code), String(issue?.path[0] ?? ""));
  }
  return { kind, payload: parsed.data } as SubmittedRequest;
}

/** El regreso de una licencia va desde mañana y hasta un año (Est. art. 5.4). */
function assertLeaveWindow({ until }: LeavePayload): void {
  const today = todayKey();
  const error = leaveUntilError(until, today);
  if (error) {
    const latestDate = formatDay(leaveWindow(today).max);
    throw new DomainError(t(error, { fecha: latestDate }), "until");
  }
}

async function assertTransferable(personId: string, payload: TransferPayload): Promise<void> {
  const mine = await getCurrentMembership(personId);
  const limits = await committeeLimits();
  const change = resultingCommittees(mine.committees, payload, limits);
  if (change.error) {
    throw new DomainError(t(change.error, limits), "joinCommitteeIds");
  }
  // El id llega del cliente (ADR-072): un comité desactivado no recibe a nadie (ADR-073).
  const joining = await listCommitteesByIds(payload.joinCommitteeIds);
  const inactive = joining.find((item) => !item.live);
  if (inactive) {
    throw new DomainError(t("T-2618", { comité: inactive.name }), "joinCommitteeIds");
  }
}

/**
 * La ocasión de la excusa: del término, no cancelada, sin asistencia registrada y a más tardar tres
 * días hábiles después (Anexo 1, parágrafo 1).
 */
async function requireExcusableOccasion(
  personId: string,
  termId: string,
  excuse: ExcusePayload,
): Promise<string> {
  const occasion = await findOccasion(excuse.occasionId);
  if (
    !occasion ||
    occasion.termId !== termId ||
    occasion.status === "CANCELLED" ||
    occasion.status === "DRAFT"
  ) {
    throw new DomainError(t("T-2227"), "occasionId");
  }
  if (excuseDeadline(occasion.startsAt) < new Date() && !excuse.lateSubmission) {
    throw new DomainError(t("T-2219"), "lateSubmission");
  }
  if (!canRequestExcuse(await findCheckIn(occasion.id, personId))) {
    throw new DomainError(t("T-2223"), "occasionId");
  }
  return occasion.id;
}

/** Una pendiente por persona y tipo, y una excusa pendiente por ocasión: lo cuida la base. */
function rethrowPendingDuplicate(error: unknown, kindLabel: string): never {
  if (isUniqueViolation(error, "request_pending_unique")) {
    throw new DomainError(t("T-891", { tipo: kindLabel }));
  }
  if (isUniqueViolation(error, "request_excuse_pending_unique")) {
    throw new DomainError(t("T-2220"), "occasionId");
  }
  throw error;
}

/**
 * Desde Mi OE: solo un miembro activo; valida el payload por tipo y, en un cambio de comité, el
 * conjunto resultante; abre la tarea para GH en la misma transacción y emite `request.created`.
 */
export async function createRequestAs(
  actor: Actor & { personId: string },
  kind: RequestKind,
  raw: unknown,
): Promise<{ id: string }> {
  const membership = await getMembershipRef(actor.personId);
  if (!membership || membership.status !== "ACTIVE") {
    throw new DomainError(t("T-892"));
  }
  const submitted = parseSubmitted(kind, raw);
  const { payload } = submitted;
  if (submitted.kind === "LEAVE") {
    assertLeaveWindow(submitted.payload);
  }
  if (submitted.kind === "TRANSFER") {
    await assertTransferable(actor.personId, submitted.payload);
  }
  const [term, who] = await Promise.all([getCurrentTerm(), getPersonRecord(actor.personId)]);
  if (!term || !who) {
    throw new DomainError(t("T-989"));
  }
  const kindLabel = requestKindLabel(kind);
  const occasionId =
    submitted.kind === "EXCUSE"
      ? await requireExcusableOccasion(actor.personId, term.id, submitted.payload)
      : null;
  const givesConsent =
    submitted.kind === "RESIGNATION" &&
    (submitted.payload.memorialConsent || submitted.payload.contactConsent);
  return runCommand(actor, async (ctx) => {
    if (givesConsent) {
      await requirePrivacyPolicyVersion(ctx);
    }
    const created = await writtenRow(
      ctx.tx
        .insert(request)
        .values({ personId: actor.personId, kind, termId: term.id, occasionId, payload })
        .returning({ id: request.id })
        .catch((error: unknown) => rethrowPendingDuplicate(error, kindLabel)),
    );
    const opened = await openTaskForReason(ctx, {
      reason: { type: "REQUEST", requestId: created.id, personId: actor.personId },
      title: t("T-1009", { nombre: `${who.firstName} ${who.lastName}`.trim(), tipo: kindLabel }),
      assigneeId: null,
      due: { businessDays: "requests.taskDays" },
      requestedById: actor.personId,
    });
    await ctx.tx.update(request).set({ taskId: opened.id }).where(eq(request.id, created.id));
    await ctx.audit({
      action: "request.created",
      entityType: "request",
      entityId: created.id,
      after: { kind, payload },
    });
    await ctx.emit(
      eventOf(requestCreated, {
        actorId: actor.personId,
        personId: actor.personId,
        requestId: created.id,
        kind,
        kindLabel,
      }),
    );
    return { id: created.id };
  });
}

/** La persona retira su solicitud mientras esté pendiente; la tarea se cierra. */
export async function withdrawRequestAs(
  actor: Actor & { personId: string },
  requestId: string,
): Promise<void> {
  return runCommand(actor, async (ctx) => {
    const [row] = await ctx.tx
      .select()
      .from(request)
      .where(eq(request.id, requestId))
      .for("update");
    if (!row || row.personId !== actor.personId) {
      throw new DomainError(t("T-032"));
    }
    if (row.status !== "PENDING") {
      throw new DomainError(t("T-1007"));
    }
    await ctx.tx
      .update(request)
      .set({ status: "WITHDRAWN", decidedAt: new Date() })
      .where(eq(request.id, requestId));
    if (row.taskId) {
      await completeTask(ctx, row.taskId);
    }
    await ctx.audit({
      action: "request.withdrawn",
      entityType: "request",
      entityId: requestId,
      before: { status: row.status },
      after: { status: "WITHDRAWN" },
    });
    await ctx.emit(
      eventOf(requestWithdrawn, {
        actorId: actor.personId,
        personId: row.personId,
        requestId,
        kind: row.kind,
        kindLabel: requestKindLabel(row.kind),
      }),
    );
  });
}

interface DecisionInput {
  decision: "APPROVED" | "REJECTED";
  reason?: string | undefined;
}

async function sentAfterDeadline(row: RequestRecord): Promise<boolean> {
  const occasion = await findOccasion(row.occasionId);
  return occasion !== undefined && isPastDeadline(row, occasion);
}

/** La solicitud por decidir; rechazar exige motivo, y aprobar una excusa tardía también. */
async function requireDecidable(
  requestId: string,
  approved: boolean,
  reason: string,
): Promise<RequestView> {
  const lacksReason = reason.length < 2;
  if (!approved && lacksReason) {
    throw new DomainError(t("T-1003"), "reason");
  }
  const current = requireFound(await getRequest(requestId));
  if (current.status !== "PENDING") {
    throw new DomainError(t("T-1007"));
  }
  if (approved && lacksReason && current.kind === "EXCUSE" && (await sentAfterDeadline(current))) {
    throw new DomainError(t("T-2337"), "reason");
  }
  return current;
}

/**
 * GH decide (ADMIN): aprobar ejecuta el comando de `people` en la misma transacción (licencia, baja
 * con motivo retiro, o comités del término siguiente con transferencia); rechazar exige motivo.
 * Cierra la tarea y emite `request.decided` (línea de tiempo y correo T-205).
 */
export async function decideRequestAs(
  actor: Actor,
  requestId: string,
  input: DecisionInput,
): Promise<void> {
  const approved = input.decision === "APPROVED";
  const reason = input.reason?.trim() ?? "";
  const current = await requireDecidable(requestId, approved, reason);
  // Lecturas cruzadas antes de la transacción (people, terms y participation por getDb()). Los
  // comités de quien pide un cambio de comité no van acá: se leen adentro, bajo candado (ADR-121).
  const [who, term, limits, gamification] = await Promise.all([
    getPersonRecord(current.personId),
    getCurrentTerm(),
    committeeLimits(),
    // La excusa libera el premio reservado de una asistencia pendiente (ADR-067).
    approved && current.kind === "EXCUSE" ? loadGamificationSettings() : null,
  ]);
  if (!who) {
    throw new DomainError(t("T-032"));
  }
  return runCommand(actor, async (ctx) => {
    const [row] = await ctx.tx
      .select()
      .from(request)
      .where(eq(request.id, requestId))
      .for("update");
    if (!row || row.status !== "PENDING") {
      throw new DomainError(t("T-1007"));
    }
    const appliedTermId = approved ? await apply(ctx, row, { term, limits, gamification }) : null;
    await ctx.tx
      .update(request)
      .set({
        status: input.decision,
        reason: reason || null,
        decidedById: ctx.actor.personId,
        decidedAt: new Date(),
      })
      .where(eq(request.id, requestId));
    if (row.taskId) {
      await completeTask(ctx, row.taskId);
    }
    await ctx.audit({
      action: approved ? "request.approved" : "request.rejected",
      entityType: "request",
      entityId: requestId,
      before: { status: "PENDING" },
      after: {
        status: input.decision,
        reason: reason || null,
        appliedTermId,
      },
    });
    await ctx.emit(
      eventOf(requestDecided, {
        actorId: ctx.actor.personId,
        personId: row.personId,
        requestId,
        kind: row.kind,
        kindLabel: requestKindLabel(row.kind),
        status: input.decision,
        reason: reason || null,
        email: who.email,
        firstName: who.preferredName || who.firstName,
      }),
    );
  });
}

interface ApplyContext {
  term: TermRow | null;
  limits: { min: number; max: number };
  gamification: GamificationSettings | null;
}

async function applyExcuse(
  ctx: CommandContext,
  row: RequestRecord,
  settings: GamificationSettings | null,
): Promise<void> {
  const payload = REQUEST_PAYLOAD_SCHEMAS.EXCUSE.parse(row.payload);
  if (!row.occasionId) {
    throw new DomainError(t("T-2227"));
  }
  if (!settings) {
    throw new Error("Falta la configuración de gamificación para aplicar la excusa");
  }
  await excuseCheckIn(
    ctx,
    {
      occasionId: row.occasionId,
      personId: row.personId,
      reason: `${excuseCauseLabel(payload.cause)}: ${payload.reason}`,
    },
    { settings },
  );
}

async function applyLeave(ctx: CommandContext, row: RequestRecord): Promise<void> {
  const payload = REQUEST_PAYLOAD_SCHEMAS.LEAVE.parse(row.payload);
  await changeMembershipStatus(ctx, row.personId, {
    to: "ON_LEAVE",
    reason: payload.reason,
    leaveUntil: payload.until,
  });
}

async function applyResignation(ctx: CommandContext, row: RequestRecord): Promise<void> {
  const { reason, ...consent } = REQUEST_PAYLOAD_SCHEMAS.RESIGNATION.parse(row.payload);
  await endMembership(ctx, row.personId, {
    endReason: "RESIGNATION",
    note: reason,
    ...consent,
    consentSource: "SELF",
  });
}

/** Deja los comités del término siguiente y devuelve ese término. */
async function applyTransfer(
  ctx: CommandContext,
  row: RequestRecord,
  { term, limits }: ApplyContext,
): Promise<string> {
  const payload = REQUEST_PAYLOAD_SCHEMAS.TRANSFER.parse(row.payload);
  if (!term) {
    throw new DomainError(t("T-989"));
  }
  // El término siguiente va primero: si hay que crearlo toma el candado del calendario, y ese se
  // toma antes que la fila de una membresía, como hace el roster.
  const next = await ensureNextTerm(ctx, term);
  // Los comités se leen con la fila de la membresía tomada: leídos antes de la transacción, un
  // cambio de comités que confirmara en el medio quedaría fuera del término siguiente.
  const mine = await getCurrentMembershipForUpdate(ctx.tx, row.personId);
  const change = resultingCommittees(mine.committees, payload, limits);
  if (change.error) {
    throw new DomainError(t(change.error, limits));
  }
  await setCommitteeMemberships(ctx, row.personId, next.id, change.rows);
  return next.id;
}

/** Ejecuta lo aprobado; un cambio de comité devuelve el término en el que quedó. */
async function apply(
  ctx: CommandContext,
  row: RequestRecord,
  context: ApplyContext,
): Promise<string | null> {
  switch (row.kind) {
    case "EXCUSE":
      await applyExcuse(ctx, row, context.gamification);
      return null;
    case "LEAVE":
      await applyLeave(ctx, row);
      return null;
    case "RESIGNATION":
      await applyResignation(ctx, row);
      return null;
    case "TRANSFER":
      return applyTransfer(ctx, row, context);
  }
}

/** La dirección del comité decide una excusa solo si la ocasión es de su comité. */
export async function decideExcuseForCommitteeAs(
  actor: Actor,
  requestId: string,
  committeeId: string,
  input: DecisionInput,
): Promise<void> {
  const current = await getRequest(requestId);
  if (!current || current.kind !== "EXCUSE" || !current.occasionId) {
    throw new DomainError(t("T-032"));
  }
  const occasion = await findOccasion(current.occasionId);
  if (!occasion || occasion.committeeId !== committeeId) {
    throw new DomainError(t("T-032"));
  }
  if (input.decision === "APPROVED" && isPastDeadline(current, occasion)) {
    throw new DomainError(t("T-2337"));
  }
  await decideRequestAs(actor, requestId, input);
}
