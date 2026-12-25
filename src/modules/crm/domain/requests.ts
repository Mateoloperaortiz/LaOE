import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { requestCreated, requestDecided, requestWithdrawn } from "@/domain-events/crm";
import { eventOf } from "@/domain-events/define";
import {
  canRequestExcuse,
  excuseCheckIn,
  findCheckIn,
  type GamificationSettings,
  getOccasionsByIds,
  listOccasionsForTerm,
  loadGamificationSettings,
} from "@/modules/participation";
import {
  changeMembershipStatus,
  endMembership,
  getMembershipRef,
  getMyMembership,
  getMyMembershipForUpdate,
  getPeopleByIds,
  getPersonRecord,
  leaveUntilError,
  leaveWindow,
  listCommitteesByIds,
  setCommitteeMemberships,
} from "@/modules/people";
import { requireConfig, requirePrivacyPolicyVersion } from "@/modules/system";
import { ensureNextTerm, getCurrentTerm, type TermRow } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { addBusinessDays, formatDate, todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { request } from "../schema";
import {
  EXCUSE_BUSINESS_DAYS,
  EXCUSE_CAUSES,
  type ExcusePayload,
  type LeavePayload,
  REQUEST_KINDS,
  REQUEST_PAYLOAD_SCHEMAS,
  REQUEST_STATUSES,
  type RequestKind,
  type RequestStatus,
  resultingCommittees,
  type TransferPayload,
} from "./requests-pure";
import { completeTask, openTaskForReason } from "./tasks";

// Solicitudes del miembro (ADR-031, ADR-037): nada cambia hasta que GH aprueba; aprobar ejecuta en
// la misma transacción el comando de `people` que haría a mano; rechazar exige motivo; la persona
// puede retirar una pendiente. Una pendiente por persona y tipo.

type RequestRecord = typeof request.$inferSelect;

export interface RequestView extends RequestRecord {
  personName: string;
  personEmail: string;
  kindLabel: string;
  statusLabel: string;
  /** Resumen legible del payload (T-1010 a T-1012). */
  detail: string;
  decidedByName: string | null;
}

export function requestKindLabel(kind: RequestKind): string {
  return tLabels("T-894", REQUEST_KINDS)[kind] ?? kind;
}

export function requestStatusLabel(status: RequestStatus): string {
  return tLabels("T-876", REQUEST_STATUSES)[status] ?? status;
}

/** Causal del Anexo 1 en el orden de T-2215 (ADR-060). */
export function excuseCauseLabel(cause: string): string {
  const causes: Readonly<Record<string, string>> = tLabels("T-2215", EXCUSE_CAUSES);
  return causes[cause] ?? cause;
}

/** Hasta cuándo se presenta la excusa de una ocasión: tres días hábiles después (Anexo 1, par. 1). */
export function excuseDeadline(startsAt: Date): Date {
  return addBusinessDays(startsAt, EXCUSE_BUSINESS_DAYS);
}

async function findOccasion(id: string | null) {
  return id ? (await getOccasionsByIds([id])).get(id) : undefined;
}

function isPastDeadline(row: RequestRecord, occasion: { startsAt: Date }): boolean {
  return row.createdAt > excuseDeadline(occasion.startsAt);
}

async function describeExcuse(payload: unknown, occasionId: string | null): Promise<string> {
  const parsed = REQUEST_PAYLOAD_SCHEMAS.EXCUSE.safeParse(payload);
  const occasion = await findOccasion(occasionId);
  return t("T-2216", {
    ocasión: occasion?.title ?? "",
    causal: parsed.success ? excuseCauseLabel(parsed.data.cause) : t("T-1015"),
  });
}

function describeLeave(payload: unknown): string {
  const parsed = REQUEST_PAYLOAD_SCHEMAS.LEAVE.safeParse(payload);
  const [conFecha, sinFecha] = tList("T-1010");
  return parsed.success && parsed.data.until
    ? conFecha.replace("{fecha}", formatDate(new Date(`${parsed.data.until}T12:00:00Z`)))
    : sinFecha;
}

async function describeTransfer(payload: unknown): Promise<string> {
  const parsed = REQUEST_PAYLOAD_SCHEMAS.TRANSFER.safeParse(payload);
  const leaving = parsed.success ? parsed.data.leaveCommitteeIds : [];
  const joining = parsed.success ? parsed.data.joinCommitteeIds : [];
  const committees = await listCommitteesByIds([...leaving, ...joining]);
  const nameById = new Map(committees.map((row) => [row.id, row.name]));
  const names = (ids: string[]) =>
    ids.map((id) => nameById.get(id) ?? id).join(", ") || t("T-1015");
  return t("T-1011", { deja: names(leaving), entra: names(joining) });
}

async function describe(row: RequestRecord): Promise<string> {
  switch (row.kind) {
    case "EXCUSE":
      return describeExcuse(row.payload, row.occasionId);
    case "LEAVE":
      return describeLeave(row.payload);
    case "RESIGNATION":
      return t("T-1012");
    case "TRANSFER":
      return describeTransfer(row.payload);
  }
}

async function toViews(rows: RequestRecord[]): Promise<RequestView[]> {
  const people = await getPeopleByIds([
    ...rows.map((row) => row.personId),
    ...rows.flatMap((row) => (row.decidedById ? [row.decidedById] : [])),
  ]);
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      personName: people.get(row.personId)?.fullName ?? "",
      personEmail: people.get(row.personId)?.email ?? "",
      kindLabel: requestKindLabel(row.kind),
      statusLabel: requestStatusLabel(row.status),
      detail: await describe(row),
      decidedByName: row.decidedById ? (people.get(row.decidedById)?.fullName ?? null) : null,
    })),
  );
}

interface RequestListParams {
  status?: string | undefined;
  kind?: string | undefined;
  personId?: string | undefined;
  /** La Mesa lee primero las más viejas (ADR-159); la bandeja, las más recientes. */
  order?: "newest" | "oldest" | undefined;
  page: number;
  pageSize: number;
}

export async function listRequests(
  params: RequestListParams,
): Promise<{ rows: RequestView[]; total: number }> {
  const status = REQUEST_STATUSES.find((item) => item === params.status);
  const kind = REQUEST_KINDS.find((item) => item === params.kind);
  const where = and(
    status && eq(request.status, status),
    kind && eq(request.kind, kind),
    params.personId ? eq(request.personId, params.personId) : undefined,
  );
  const db = getDb();
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(request)
      .where(where)
      .orderBy(params.order === "oldest" ? asc(request.createdAt) : desc(request.createdAt))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize),
    db.select({ n: count() }).from(request).where(where),
  ]);
  return { rows: await toViews(rows), total: total?.n ?? 0 };
}

export async function getRequest(id: string): Promise<RequestView | null> {
  const rows = await getDb().select().from(request).where(eq(request.id, id)).limit(1);
  return (await toViews(rows))[0] ?? null;
}

export async function getRequestByTask(taskId: string): Promise<RequestView | null> {
  const rows = await getDb().select().from(request).where(eq(request.taskId, taskId)).limit(1);
  return (await toViews(rows))[0] ?? null;
}

/** Las solicitudes de una persona, de la más reciente a la más vieja (Mi OE y Persona 360). */
export async function listRequestsByPerson(personId: string): Promise<RequestView[]> {
  const rows = await getDb()
    .select()
    .from(request)
    .where(eq(request.personId, personId))
    .orderBy(desc(request.createdAt));
  return toViews(rows);
}

export async function countPendingRequests(): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(request)
    .where(eq(request.status, "PENDING"));
  return row?.n ?? 0;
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
    const code = issue?.message.startsWith("T-") ? issue.message : "T-880";
    throw new DomainError(t(code as "T-880"), String(issue?.path[0] ?? ""));
  }
  return { kind, payload: parsed.data } as SubmittedRequest;
}

/** El regreso de una licencia va desde mañana y hasta un año (Est. art. 5.4). */
function assertLeaveWindow({ until }: LeavePayload): void {
  const today = todayKey();
  const error = leaveUntilError(until, today);
  if (error) {
    const fecha = formatDate(new Date(`${leaveWindow(today).max}T12:00:00Z`));
    throw new DomainError(t(error, { fecha }), "until");
  }
}

async function assertTransferable(personId: string, payload: TransferPayload): Promise<void> {
  const mine = await getMyMembership(personId);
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
  const row = await findOccasion(excuse.occasionId);
  if (!row || row.termId !== termId || row.status === "CANCELLED" || row.status === "DRAFT") {
    throw new DomainError(t("T-2227"), "occasionId");
  }
  if (excuseDeadline(row.startsAt) < new Date() && !excuse.lateSubmission) {
    throw new DomainError(t("T-2219"), "occasionId");
  }
  if (!canRequestExcuse(await findCheckIn(row.id, personId))) {
    throw new DomainError(t("T-2223"), "occasionId");
  }
  return row.id;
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
    const [created] = await ctx.tx
      .insert(request)
      .values({ personId: actor.personId, kind, termId: term.id, occasionId, payload })
      .returning({ id: request.id })
      .catch((error: unknown) => rethrowPendingDuplicate(error, kindLabel));
    if (!created) {
      throw new Error("No se pudo crear la solicitud");
    }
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
  const current = await getRequest(requestId);
  if (!current) {
    throw new DomainError(t("T-032"));
  }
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
  const mine = await getMyMembershipForUpdate(ctx.tx, row.personId);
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

// Excusas por comité: quien tiene PERMANENCE en el comité decide las excusas sobre las ocasiones de
// ese comité; la comprobación de la capacidad la hace la acción.

/** Excusas pendientes sobre ocasiones de un comité en un término, de la más reciente a la más vieja. */
export async function listPendingExcusesForCommittee(
  committeeId: string,
  termId: string,
): Promise<RequestView[]> {
  const occasionIds = (await listOccasionsForTerm(termId))
    .filter((row) => row.committeeId === committeeId)
    .map((row) => row.id);
  if (occasionIds.length === 0) {
    return [];
  }
  const rows = await getDb()
    .select()
    .from(request)
    .where(
      and(
        eq(request.kind, "EXCUSE"),
        eq(request.status, "PENDING"),
        inArray(request.occasionId, occasionIds),
      ),
    )
    .orderBy(desc(request.createdAt));
  return toViews(rows);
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
  const row = await findOccasion(current.occasionId);
  if (!row || row.committeeId !== committeeId) {
    throw new DomainError(t("T-032"));
  }
  if (input.decision === "APPROVED" && isPastDeadline(current, row)) {
    throw new DomainError(t("T-2337"));
  }
  await decideRequestAs(actor, requestId, input);
}
