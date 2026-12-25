import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { checkIn, occasion } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import { CHECK_IN_STATUSES, type CheckInStatus } from "./check-in-pure";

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

export function termCheckIns(exec: Executor, termId: string, condition: SQL | undefined) {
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
