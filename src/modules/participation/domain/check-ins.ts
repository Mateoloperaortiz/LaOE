import { and, asc, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { CommandContext, Executor } from "@/db/tx";
import { lockPersonAnonymization } from "@/modules/people";
import { lockOpenTermPoints, lockTermPoints } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { asScopeId } from "@/shared/lib/scope-id";
import { checkIn, occasion } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import { lockParticipationBatch } from "./batch-lock";
import {
  type AttendanceExtent,
  type AttendanceList,
  CHECK_IN_STATUSES,
  type CheckInDecision,
  type CheckInOutcome,
  type CheckInStatus,
  canCancelWithOccasion,
  canTransitionCheckIn,
  closedToSelf,
  ELIGIBLE_STATUSES,
  initialStatus,
  type MembershipRef,
  outcomeFor,
  type SelfCheckInEligibilityDenial,
  selfCheckInEligibilityDenial,
  statusForDecision,
} from "./check-in-pure";
import { AlreadyCheckedIn, checkInStatusLabel, transitionCheckIn } from "./check-in-transition";
import type { GamificationSettings, MemberContext } from "./member-context";
import { type OccasionRow, occasionStateError } from "./occasions";
import { verifyRotatingCode } from "./rotating-code-pure";

// Check-ins (ADR-006, ADR-035): el unique (ocasión, persona) decide los duplicados y los efectos
// viajan por outbox. Cada camino valida su entrada, toma sus candados y hace una sola llamada a
// `transitionCheckIn` (ADR-119), que escribe la fila, el crédito, la auditoría y los eventos.
//
// Orden de candados (ADR-116), el mismo en todos los caminos: término (compartido; los lotes,
// exclusivo desde el inicio) → ocasión (compartido; abrir, cerrar y cancelar la toman exclusiva) →
// persona (compartido, solo la excusa) → asistencias (fila, por id; la que nace se inserta aquí) →
// recálculo del puntaje (`score:<ocasión>` en el outbox: el segundo que lo encola espera al
// primero) → premio (`reward:<persona>`, su fila, el booster) → reto presencial y su entrega. Quien
// toma varias asistencias las toma todas antes de encolar nada.

export type CheckInRow = typeof checkIn.$inferSelect;

async function readOccasion(ctx: CommandContext, id: string): Promise<OccasionRow | null> {
  const [row] = await ctx.tx.select().from(occasion).where(eq(occasion.id, id)).limit(1);
  return row ?? null;
}

async function requireOccasion(ctx: CommandContext, id: string): Promise<OccasionRow> {
  const row = await readOccasion(ctx, id);
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  return row;
}

/**
 * La ocasión, tomada para leer su estado después del término: se valida contra lo que devuelve
 * esto, nunca contra `observed`, la lectura sin candado que solo dijo de qué término era.
 */
async function lockOccasion(ctx: CommandContext, observed: OccasionRow): Promise<OccasionRow> {
  const [row] = await ctx.tx
    .select()
    .from(occasion)
    .where(eq(occasion.id, observed.id))
    .for("share");
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  // Solo un borrador cambia de término: si pasó entre las dos lecturas, el candado tomado no es el suyo.
  if (row.termId !== observed.termId) {
    throw new DomainError(t("T-260"));
  }
  return row;
}

/** El organizador registra con la ocasión abierta; la consola, también con la ocasión cerrada. */
function assertOpenForOrganizer(row: OccasionRow, source: "HOST" | "ADMIN"): void {
  if (row.status !== "OPEN" && !(source === "ADMIN" && row.status === "CLOSED")) {
    throw source === "HOST" ? new DomainError(t("T-620")) : occasionStateError(row.status);
  }
}

export async function findCheckIn(
  occasionId: string,
  personId: string,
  exec: Executor = getDb(),
): Promise<CheckInRow | null> {
  const [row] = await exec
    .select()
    .from(checkIn)
    .where(and(eq(checkIn.occasionId, occasionId), eq(checkIn.personId, personId)))
    .limit(1);
  return row ?? null;
}

/**
 * Asistencias que ya existen, tomadas para cambiarlas en orden de id. Toda transición valida contra
 * lo que devuelve esto. La condición es obligatoria: sin ella tomaría la tabla entera. `for no key
 * update` es el candado del `update` que sigue y no frena a quien solo la referencia por clave foránea.
 */
async function lockCheckIns(ctx: CommandContext, where: SQL): Promise<CheckInRow[]> {
  return ctx.tx.select().from(checkIn).where(where).orderBy(asc(checkIn.id)).for("no key update");
}

function ofPerson(occasionId: string, personId: string): SQL {
  return sql`${eq(checkIn.occasionId, occasionId)} and ${eq(checkIn.personId, personId)}`;
}

function wrongStatusError(status: CheckInStatus): DomainError {
  return new DomainError(t("T-676", { estado: checkInStatusLabel(status).toLowerCase() }));
}

// Check-in propio desde /a/[publicId].

interface SelfCheckInInput {
  occasionId: string;
  personId: string;
  code?: string | null | undefined;
  /** Booster a apuntar a la ocasión dentro de la misma transacción (ADR-067). */
  boosterId?: string | null | undefined;
  now?: Date | undefined;
}

interface SelfCheckInContext {
  membership: MembershipRef | null;
  /** Obligatoria: los ganchos del premio corren en toda transición. */
  settings: GamificationSettings;
  /** Contexto del miembro para validar el objetivo del booster. */
  member?: MemberContext | null | undefined;
}

type SelfCheckInDenial =
  | "NOT_FOUND"
  | SelfCheckInEligibilityDenial
  | "CODE_REQUIRED"
  | "BAD_CODE"
  | "BOOSTER";

export type SelfCheckInResult =
  | {
      ok: true;
      outcome: CheckInOutcome;
      status: CheckInStatus;
      points: number;
      checkInId: string;
    }
  | { ok: false; reason: SelfCheckInDenial; opensAt?: Date; message?: string }
  | { ok: false; reason: "ALREADY"; existing: CheckInRow };

/** Toma el término si sus puntos siguen abiertos: haberlos cerrado es un dato del motivo, no un error. */
async function lockTermIfOpen(ctx: CommandContext, termId: string): Promise<boolean> {
  try {
    await lockOpenTermPoints(ctx.tx, termId);
    return true;
  } catch (error) {
    if (error instanceof DomainError && error.message === t("T-629")) {
      return false;
    }
    throw error;
  }
}

function rotatingCodeDenial(
  row: OccasionRow,
  code: string,
  now: Date,
): "CODE_REQUIRED" | "BAD_CODE" | null {
  if (!row.requireRotatingCode) return null;
  if (!code) return "CODE_REQUIRED";
  return row.rotatingSecret && verifyRotatingCode(row.rotatingSecret, row.id, code, now)
    ? null
    : "BAD_CODE";
}

/**
 * Valida en orden: ocasión → estado → término → ventana → membresía → solo nuevos → código
 * (`selfCheckInEligibilityDenial`, ADR-120). `AlreadyCheckedIn` y `BoosterDenied` deshacen la
 * transacción y el wrapper las responde afuera.
 */
export async function checkInSelf(
  ctx: CommandContext,
  input: SelfCheckInInput,
  context: SelfCheckInContext,
): Promise<SelfCheckInResult> {
  const now = input.now ?? new Date();
  const observed = await readOccasion(ctx, input.occasionId);
  if (!observed) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const existing = await findCheckIn(observed.id, input.personId, ctx.tx);
  if (existing) {
    return { ok: false, reason: "ALREADY", existing };
  }
  // Lo único que se adelanta sobre la lectura sin candado: responde sin tomar el término ni la fila.
  const closed = closedToSelf(observed.status);
  if (closed) {
    return { ok: false, reason: closed };
  }
  const termClosed = !(await lockTermIfOpen(ctx, observed.termId));
  // El estado se vuelve a leer con la ocasión tomada. Con el término cerrado no se toma: nada se escribe.
  const row = termClosed ? observed : await lockOccasion(ctx, observed);
  const denial = selfCheckInEligibilityDenial({
    occasion: row,
    termClosed,
    membership: context.membership,
    now,
  });
  if (denial) {
    return denial === "NOT_OPEN_YET"
      ? { ok: false, reason: denial, opensAt: row.checkInOpensAt }
      : { ok: false, reason: denial };
  }
  // Con los puntos cerrados siempre hay motivo; si un día no lo hubiera, esto falla cerrado.
  if (termClosed) {
    throw new DomainError(t("T-629"));
  }
  const codeDenial = rotatingCodeDenial(row, input.code?.trim() ?? "", now);
  if (codeDenial) {
    return { ok: false, reason: codeDenial };
  }
  const status = initialStatus("SELF_QR", row.approval);
  const created = await transitionCheckIn(
    ctx,
    {
      occasion: row,
      personId: input.personId,
      current: null,
      to: status,
      source: "SELF_QR",
      booster: input.boosterId
        ? { id: input.boosterId, member: context.member ?? null }
        : undefined,
      now,
    },
    context,
  );
  return {
    ok: true,
    outcome: outcomeFor(status, row.points),
    status,
    points: status === "APPROVED" ? row.points : 0,
    checkInId: created.id,
  };
}

// Check-in por el organizador (modo anfitrión o alta manual desde la consola).

export interface HostCheckInInput {
  occasionId: string;
  personId: string;
  personName: string;
  source: "HOST" | "ADMIN";
  /** El reintento del escáner confirma el mismo registro aunque la primera respuesta se pierda. */
  scan?: "LIVE" | "QUEUED";
  attendanceExtent?: AttendanceExtent | undefined;
  attendanceList?: AttendanceList | null | undefined;
  now?: Date;
}

function assertInvited(
  row: OccasionRow,
  membership: MembershipRef | null,
  personName: string,
): void {
  if (!membership || !ELIGIBLE_STATUSES.includes(membership.status)) {
    throw new DomainError(t("T-673", { nombre: personName }));
  }
  if (row.newMembersOnly && membership.firstTermId !== row.termId) {
    throw new DomainError(t("T-674", { nombre: personName }));
  }
}

/** Una parcial es de una sola toma de asistencia y solo de asamblea; una completa no lleva toma. */
function assertAttendance(
  row: OccasionRow,
  extent: AttendanceExtent,
  list: AttendanceList | null,
): void {
  if (extent !== "FULL" && extent !== "PARTIAL") {
    throw new DomainError(t("T-260"), "attendanceExtent");
  }
  if (extent === "FULL") {
    if (list !== null) throw new DomainError(t("T-3593"), "attendanceList");
    return;
  }
  if (row.kind !== "ASSEMBLY") {
    throw new DomainError(t("T-3591"), "attendanceExtent");
  }
  if (list !== "FIRST" && list !== "SECOND") {
    throw new DomainError(t("T-3592"), "attendanceList");
  }
}

/** El organizador da fe: nace aprobado aunque la ocasión sea de aprobación manual. Reaprueba un rechazo. */
export async function hostCheckIn(
  ctx: CommandContext,
  input: HostCheckInInput,
  context: { membership: MembershipRef | null; settings: GamificationSettings },
): Promise<{ checkInId: string; points: number }> {
  const now = input.now ?? new Date();
  const observed = await requireOccasion(ctx, input.occasionId);
  // Lo que el escáner encoló sin conexión no aprovecha el permiso de la consola sobre lo cerrado.
  const openFor = input.scan === "QUEUED" ? "HOST" : input.source;
  if (input.scan && observed.status === "CLOSED") {
    const previous = await findCheckIn(observed.id, input.personId, ctx.tx);
    if (previous?.status === "APPROVED") return { checkInId: previous.id, points: observed.points };
  }
  assertOpenForOrganizer(observed, openFor);
  assertInvited(observed, context.membership, input.personName);
  await lockOpenTermPoints(ctx.tx, observed.termId);
  const row = await lockOccasion(ctx, observed);
  assertOpenForOrganizer(row, openFor);
  const extent = input.attendanceExtent ?? "FULL";
  const list = input.attendanceList ?? null;
  assertAttendance(row, extent, list);
  const [existing] = await lockCheckIns(ctx, ofPerson(row.id, input.personId));
  if (existing) {
    if (input.scan && existing.status === "APPROVED") {
      return { checkInId: existing.id, points: row.points };
    }
    if (
      (input.attendanceExtent !== undefined && extent !== existing.attendanceExtent) ||
      (input.attendanceList !== undefined && list !== existing.attendanceList)
    ) {
      throw new DomainError(t("T-3594"), "attendanceExtent");
    }
    if (!canTransitionCheckIn(existing.status, "APPROVED")) {
      throw new DomainError(t("T-601", { nombre: input.personName }));
    }
    await decide(
      ctx,
      { current: existing, occasion: row, decision: "APPROVE", reason: null, now },
      context,
    );
    return { checkInId: existing.id, points: row.points };
  }
  const created = await transitionCheckIn(
    ctx,
    {
      occasion: row,
      personId: input.personId,
      current: null,
      to: "APPROVED",
      source: input.source,
      attendanceExtent: extent,
      attendanceList: list,
      now,
    },
    context,
  );
  return { checkInId: created.id, points: row.points };
}

// Decisiones sobre un check-in (aprobar, rechazar, anular).

/** Valida contra las filas retenidas: `current` de `lockCheckIns` y `occasion` de `lockOccasion`. */
async function decide(
  ctx: CommandContext,
  change: {
    current: CheckInRow;
    occasion: OccasionRow;
    decision: CheckInDecision;
    reason: string | null;
    now: Date;
  },
  context: { settings: GamificationSettings },
): Promise<void> {
  const { current, occasion: row, decision, now } = change;
  const target = statusForDecision(decision);
  if (!canTransitionCheckIn(current.status, target)) {
    throw wrongStatusError(current.status);
  }
  const reason = change.reason?.trim() || null;
  if (decision === "CANCEL" && !reason) {
    throw new DomainError(t("T-609"), "reason");
  }
  // En una ocasión cancelada ninguna asistencia vuelve a quedar aprobada; rechazar y anular solo cierran.
  if (target === "APPROVED" && row.status === "CANCELLED") {
    throw occasionStateError(row.status);
  }
  await transitionCheckIn(
    ctx,
    { occasion: row, personId: current.personId, current, to: target, reason, now },
    context,
  );
}

export interface DecideInput {
  checkInId: string;
  /** La ocasión desde cuya consola se decide; la asistencia de otra responde como inexistente (ADR-122). */
  occasionId: string;
  decision: CheckInDecision;
  reason?: string | null | undefined;
  /**
   * El estado que mostraba la fila a quien decide: si la fila tomada ya no sigue en él, recibe el
   * error de transición en vez de reaprobar sin enterarse lo que otro acaba de rechazar.
   */
  seenStatus?: CheckInStatus | undefined;
  now?: Date | undefined;
}

/**
 * Decide una asistencia por su id. La primera lectura va sin candado y solo dice de qué ocasión es,
 * que no cambia: si no es la de la consola, termina sin tomar nada de la otra.
 */
export async function decideCheckIn(
  ctx: CommandContext,
  input: DecideInput,
  context: { settings: GamificationSettings },
): Promise<void> {
  const [found] = await ctx.tx
    .select({ occasionId: checkIn.occasionId })
    .from(checkIn)
    .where(eq(checkIn.id, input.checkInId));
  const consoleOccasionId = asScopeId(input.occasionId);
  if (!found || consoleOccasionId === null || found.occasionId !== consoleOccasionId) {
    throw new DomainError(t("T-032"));
  }
  const observed = await requireOccasion(ctx, found.occasionId);
  await lockOpenTermPoints(ctx.tx, observed.termId);
  const row = await lockOccasion(ctx, observed);
  const [current] = await lockCheckIns(ctx, eq(checkIn.id, input.checkInId));
  if (!current || current.occasionId !== consoleOccasionId) {
    throw new DomainError(t("T-032"));
  }
  if (input.seenStatus !== undefined && current.status !== input.seenStatus) {
    throw wrongStatusError(current.status);
  }
  await decide(
    ctx,
    {
      current,
      occasion: row,
      decision: input.decision,
      reason: input.reason ?? null,
      now: input.now ?? new Date(),
    },
    context,
  );
}

/** Anular no es una decisión de lote: solo se anula una asistencia aprobada, y el lote decide pendientes. */
export type BatchDecision = Exclude<CheckInDecision, "CANCEL">;

/**
 * Lote de la consola («Aprobar todos») de una ocasión: con una sola asistencia ajena, el lote entero
 * responde como si no existiera. La lista llega leída antes de la transacción: la que otra persona
 * decidió en el medio se deja como quedó. Toma todas las filas antes de decidir ninguna, porque
 * aprobar la primera encola el recálculo del puntaje. Devuelve cuántas decidió.
 */
export async function decideMany(
  ctx: CommandContext,
  occasionId: string,
  checkInIds: string[],
  decision: BatchDecision,
  reason: string | null | undefined,
  context: { settings: GamificationSettings },
): Promise<number> {
  const consoleOccasionId = asScopeId(occasionId);
  if (consoleOccasionId === null) {
    throw new DomainError(t("T-032"));
  }
  const ids = [...new Set(checkInIds)];
  if (ids.length === 0) {
    return 0;
  }
  const now = new Date();
  const found = await ctx.tx
    .select({ occasionId: checkIn.occasionId })
    .from(checkIn)
    .where(inArray(checkIn.id, ids));
  if (found.length !== ids.length || found.some((item) => item.occasionId !== consoleOccasionId)) {
    throw new DomainError(t("T-032"));
  }
  const observed = await requireOccasion(ctx, consoleOccasionId);
  // El lote puede tomar rewards en otro orden que las asistencias: se excluye desde el término, para
  // no cruzarse con otro lote ni con la conciliación del semestre.
  await lockParticipationBatch(ctx.tx);
  await lockOpenTermPoints(ctx.tx, observed.termId, "exclusive");
  const row = await lockOccasion(ctx, observed);
  const rows = await lockCheckIns(ctx, inArray(checkIn.id, ids));
  if (rows.length !== ids.length || rows.some((item) => item.occasionId !== consoleOccasionId)) {
    throw new DomainError(t("T-032"));
  }
  const pending = rows.filter((item) => item.status === "PENDING");
  for (const current of pending) {
    await decide(ctx, { current, occasion: row, decision, reason: reason ?? null, now }, context);
  }
  return pending.length;
}

/**
 * Al cancelar la ocasión: anula pendientes y aprobados, revierte los créditos vivos y avisa a cada
 * persona. `row` es la ocasión como estaba antes de cancelarla, con su fila tomada por `cancelOccasion`.
 */
export async function cancelOccasionCheckIns(
  ctx: CommandContext,
  row: OccasionRow,
  reason: string,
  context: { settings: GamificationSettings; now?: Date | undefined },
): Promise<number> {
  const now = context.now ?? new Date();
  await lockOpenTermPoints(ctx.tx, row.termId);
  // Se toman todas las de la ocasión y se filtra con la fila retenida: un rechazo que alguien está
  // reaprobando no estaba pendiente ni aprobado al mirar, y sin esperarlo quedaría vivo.
  const rows = (await lockCheckIns(ctx, eq(checkIn.occasionId, row.id))).filter((item) =>
    canCancelWithOccasion(item.status),
  );
  for (const current of rows) {
    await transitionCheckIn(
      ctx,
      {
        occasion: row,
        personId: current.personId,
        current,
        to: "CANCELLED",
        reason,
        // Anular una pendiente es solo de este camino: la transición no lo admite sin la marca.
        occasionCancelled: true,
        now,
      },
      context,
    );
  }
  return rows.length;
}

// Excusa válida aceptada (ADR-060): la escribe crm al aprobar la solicitud, en la misma
// transacción. Sin puntos ni score; el efecto sobre permanencia viaja por `checkin.excused`.

interface ExcuseInput {
  occasionId: string;
  personId: string;
  reason: string;
  now?: Date | undefined;
}

/** La configuración es obligatoria: sin ella la reserva de una asistencia pendiente quedaría viva. */
export async function excuseCheckIn(
  ctx: CommandContext,
  input: ExcuseInput,
  context: { settings: GamificationSettings },
): Promise<void> {
  const row = await readOccasion(ctx, input.occasionId);
  if (!row || row.status === "CANCELLED") {
    throw new DomainError(t("T-2227"));
  }
  const now = input.now ?? new Date();
  // Compartir la barrera sin exigir puntos abiertos admite la excusa tardía (ADR-131) y hace que el
  // cierre vea la excusa completa o conserve su foto previa.
  await lockTermPoints(ctx.tx, row.termId);
  // ADR-114: el motivo es texto de la persona y no se escribe si ya fue anonimizada. Se mira con
  // candado: una anonimización que llegue ahora espera, y su aviso borra lo que aquí quede escrito.
  const who = await lockPersonAnonymization(ctx.tx, input.personId);
  if (!who) {
    throw new DomainError(t("T-032"));
  }
  const reason = who.anonymized ? null : input.reason.trim() || null;
  const [current] = await lockCheckIns(ctx, ofPerson(row.id, input.personId));
  if (current?.status === "EXCUSED") {
    return;
  }
  if (current && !canTransitionCheckIn(current.status, "EXCUSED", current.attendanceExtent)) {
    throw new DomainError(t("T-2223"));
  }
  try {
    await transitionCheckIn(
      ctx,
      {
        occasion: row,
        personId: input.personId,
        current: current ?? null,
        to: "EXCUSED",
        // Quien excusa es GH: es el origen de la asistencia si nace y el que dice el evento.
        source: "ADMIN",
        reason,
        now,
      },
      context,
    );
  } catch (error) {
    // Un registro confirmó mientras la excusa creaba la asistencia: responde como si la hubiera encontrado.
    if (error instanceof AlreadyCheckedIn) {
      throw new DomainError(t("T-2223"));
    }
    throw error;
  }
}

/**
 * Retiro de datos personales (ADR-114): vacía el motivo de las asistencias excusadas, que es texto
 * de la persona; el de un rechazo o una anulación lo escribió GH y no se toca.
 */
export async function clearExcuseReasonsFor(personId: string): Promise<number> {
  const rows = await getDb()
    .update(checkIn)
    .set({ reason: null })
    .where(and(eq(checkIn.personId, personId), eq(checkIn.status, "EXCUSED")))
    .returning({ id: checkIn.id });
  return rows.length;
}

// Lecturas.

/** Check-ins de una ocasión, del más reciente al más viejo; con `statuses` acota por estado. */
export async function listCheckIns(
  occasionId: string,
  statuses?: readonly CheckInStatus[],
): Promise<CheckInRow[]> {
  const where = statuses
    ? and(eq(checkIn.occasionId, occasionId), inArray(checkIn.status, [...statuses]))
    : eq(checkIn.occasionId, occasionId);
  return getDb().select().from(checkIn).where(where).orderBy(desc(checkIn.at));
}

/** Cuántos check-ins tiene una ocasión en cada estado; el estado que no tiene ninguno queda en 0. */
export async function countCheckInsByStatus(
  occasionId: string,
): Promise<Record<CheckInStatus, number>> {
  const rows = await getDb()
    .select({ status: checkIn.status, total: sql<number>`count(*)::int` })
    .from(checkIn)
    .where(eq(checkIn.occasionId, occasionId))
    .groupBy(checkIn.status);
  const counts = Object.fromEntries(CHECK_IN_STATUSES.map((status) => [status, 0])) as Record<
    CheckInStatus,
    number
  >;
  for (const row of rows) {
    counts[row.status] = row.total;
  }
  return counts;
}

type RecentCheckIn = Pick<
  CheckInRow,
  "id" | "personId" | "at" | "source" | "status" | "attendanceExtent" | "attendanceList"
>;

/**
 * Los últimos check-ins de una ocasión, del más reciente al más viejo, con lo que la consola en vivo
 * muestra de cada uno: sin el motivo ni quién lo decidió.
 */
export async function listRecentCheckIns(
  occasionId: string,
  limit: number,
): Promise<RecentCheckIn[]> {
  return getDb()
    .select({
      id: checkIn.id,
      personId: checkIn.personId,
      at: checkIn.at,
      source: checkIn.source,
      status: checkIn.status,
      attendanceExtent: checkIn.attendanceExtent,
      attendanceList: checkIn.attendanceList,
    })
    .from(checkIn)
    .where(eq(checkIn.occasionId, occasionId))
    .orderBy(desc(checkIn.at))
    .limit(limit);
}

/** Check-ins de una persona (todas las ocasiones), del más reciente al más viejo. */
export async function listCheckInsForPerson(personId: string): Promise<CheckInRow[]> {
  return getDb()
    .select()
    .from(checkIn)
    .where(eq(checkIn.personId, personId))
    .orderBy(desc(checkIn.at));
}

// Lecturas para permanencia (ADR-036): solo de quién es la asistencia y en qué ocasión.

interface CheckInRef {
  personId: string;
  occasionId: string;
}

function termCheckIns(exec: Executor, termId: string, condition: SQL | undefined) {
  return exec
    .select({ personId: checkIn.personId, occasionId: checkIn.occasionId })
    .from(checkIn)
    .innerJoin(occasion, eq(occasion.id, checkIn.occasionId))
    .where(and(eq(occasion.termId, termId), condition));
}

export async function listApprovedCheckInsForTerm(
  termId: string,
  exec: Executor = getDb(),
): Promise<CheckInRef[]> {
  return termCheckIns(exec, termId, approvedCompleteAttendanceCondition());
}

/** Ocasiones del término con excusa aceptada, por persona. */
export async function listExcusedCheckInsForTerm(
  termId: string,
  exec: Executor = getDb(),
): Promise<CheckInRef[]> {
  return termCheckIns(exec, termId, eq(checkIn.status, "EXCUSED"));
}

export async function listExcusedCheckInsForPersonInTerm(
  personId: string,
  termId: string,
  exec: Executor = getDb(),
): Promise<string[]> {
  const excused = and(eq(checkIn.personId, personId), eq(checkIn.status, "EXCUSED"));
  return (await termCheckIns(exec, termId, excused)).map((row) => row.occasionId);
}

export async function listApprovedCheckInsForPersonInTerm(
  personId: string,
  termId: string,
  exec: Executor = getDb(),
): Promise<string[]> {
  const approved = and(eq(checkIn.personId, personId), approvedCompleteAttendanceCondition());
  return (await termCheckIns(exec, termId, approved)).map((row) => row.occasionId);
}
