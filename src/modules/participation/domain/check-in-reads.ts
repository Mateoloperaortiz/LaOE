import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { checkIn, occasion } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import { CHECK_IN_STATUSES, type CheckInStatus } from "./check-in-pure";

export type CheckInRow = typeof checkIn.$inferSelect;

/** Del más reciente al más viejo. */
export async function listCheckIns(
  occasionId: string,
  statuses?: readonly CheckInStatus[],
): Promise<CheckInRow[]> {
  const where = statuses
    ? and(eq(checkIn.occasionId, occasionId), inArray(checkIn.status, [...statuses]))
    : eq(checkIn.occasionId, occasionId);
  return getDb().select().from(checkIn).where(where).orderBy(desc(checkIn.at));
}

/** El estado sin check-ins queda en 0. */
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

/** Del más reciente al más viejo, sin el motivo ni quién lo decidió. */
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

/** Del más reciente al más viejo. */
export async function listCheckInsForPerson(personId: string): Promise<CheckInRow[]> {
  return getDb()
    .select()
    .from(checkIn)
    .where(eq(checkIn.personId, personId))
    .orderBy(desc(checkIn.at));
}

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

export async function listExcusedCheckInsForTerm(
  termId: string,
  exec: Executor = getDb(),
): Promise<CheckInRef[]> {
  return termCheckIns(exec, termId, eq(checkIn.status, "EXCUSED"));
}
