import { and, eq, notInArray, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  listCommitteesForSelection,
  listLiveCommitteeIds,
  listLiveDirectionForTerm,
  listRepresentatives,
  listTermCommitteeMembers,
  type RepresentativeView,
} from "@/modules/people";
import { checkIn, committeeAssemblyAttendance, occasion } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";

// Asistencia de los comités a la Asamblea Directiva (Est. art. 16.2, 33.3 y 34.3; Regl. art. 14, 17
// y 64; ADR-060). La app informa: el voto y la desactivación los deciden la asamblea y la junta.

type RepresentationLadder = 0 | 1 | 2 | 3;

/** Faltas sin excusa en el término → consecuencia del Regl. art. 65, en el orden de T-2250. */
export function representationLadder(unexcused: number): RepresentationLadder {
  if (unexcused <= 0) return 0;
  if (unexcused === 1) return 1;
  return unexcused === 2 ? 2 : 3;
}

/** Máximo de faltas con excusa válida por semestre (Regl. art. 65). */
export const MAX_EXCUSED_ABSENCES = 2;

interface CommitteeAssemblyRow {
  occasionId: string;
  committeeId: string;
  termId: string;
  represented: boolean;
  excused: boolean;
  representedById: string | null;
}

/**
 * Recalcula qué comités con miembros activos estuvieron representados en una asamblea cerrada: vale
 * el titular, el suplente o cualquier cargo de dirección vivo. Devuelve cuántas filas escribió.
 */
export async function recomputeCommitteeAssembly(occasionId: string): Promise<number> {
  const db = getDb();
  const [row] = await db.select().from(occasion).where(eq(occasion.id, occasionId)).limit(1);
  if (!row || row.kind !== "ASSEMBLY" || row.status !== "CLOSED") {
    return 0;
  }
  const [members, representatives, direction, checkIns, liveCommitteeIds] = await Promise.all([
    listTermCommitteeMembers(row.termId),
    listRepresentatives(row.termId),
    listLiveDirectionForTerm(row.termId),
    db
      .select({ personId: checkIn.personId, status: checkIn.status })
      .from(checkIn)
      .where(
        and(
          eq(checkIn.occasionId, occasionId),
          or(approvedCompleteAttendanceCondition(), eq(checkIn.status, "EXCUSED")),
        ),
      ),
    listLiveCommitteeIds(),
  ]);
  const statusOf = new Map(checkIns.map((item) => [item.personId, item.status]));
  // Un comité desactivado no acumula faltas aunque le quede alguien activo (ADR-073).
  const committees = new Set(
    members
      .filter(
        (item) =>
          item.leftAt === null &&
          item.status === "ACTIVE" &&
          liveCommitteeIds.has(item.committeeId),
      )
      .map((item) => item.committeeId),
  );
  const candidates = [...representatives, ...direction];
  const now = new Date();
  const rows: CommitteeAssemblyRow[] = [...committees].map((committeeId) => {
    const personIds = candidates
      .filter((item) => item.committeeId === committeeId)
      .map((item) => item.personId);
    const representedById =
      personIds.find((personId) => statusOf.get(personId) === "APPROVED") ?? null;
    const excused =
      representedById === null &&
      personIds.some((personId) => statusOf.get(personId) === "EXCUSED");
    return {
      occasionId,
      committeeId,
      termId: row.termId,
      represented: representedById !== null,
      excused,
      representedById,
    };
  });
  await db.transaction(async (tx) => {
    for (const item of rows) {
      await tx
        .insert(committeeAssemblyAttendance)
        .values({ ...item, computedAt: now })
        .onConflictDoUpdate({
          target: [committeeAssemblyAttendance.occasionId, committeeAssemblyAttendance.committeeId],
          set: {
            represented: item.represented,
            excused: item.excused,
            representedById: item.representedById,
            computedAt: now,
          },
        });
    }
    await tx.delete(committeeAssemblyAttendance).where(
      and(
        eq(committeeAssemblyAttendance.occasionId, occasionId),
        rows.length > 0
          ? notInArray(
              committeeAssemblyAttendance.committeeId,
              rows.map((item) => item.committeeId),
            )
          : undefined,
      ),
    );
  });
  return rows.length;
}

interface AssemblyRepresentation {
  occasionId: string;
  represented: number;
  excused: number;
  total: number;
}

/** Por asamblea cerrada del término: cuántos comités estuvieron representados. */
export async function listAssemblyRepresentation(
  termId: string,
): Promise<Map<string, AssemblyRepresentation>> {
  const rows = await getDb()
    .select()
    .from(committeeAssemblyAttendance)
    .where(eq(committeeAssemblyAttendance.termId, termId));
  const byOccasion = new Map<string, AssemblyRepresentation>();
  for (const row of rows) {
    const entry = byOccasion.get(row.occasionId) ?? {
      occasionId: row.occasionId,
      represented: 0,
      excused: 0,
      total: 0,
    };
    entry.total += 1;
    if (row.represented) entry.represented += 1;
    if (row.excused) entry.excused += 1;
    byOccasion.set(row.occasionId, entry);
  }
  return byOccasion;
}

export interface CommitteeRepresentationSummary {
  committeeId: string;
  committeeName: string;
  committeeSlug: string;
  primary: RepresentativeView | null;
  alternate: RepresentativeView | null;
  /** Asambleas cerradas del término en que el comité tenía miembros activos. */
  assemblies: number;
  represented: number;
  unexcused: number;
  excused: number;
  ladder: RepresentationLadder;
  /** Más de dos faltas con excusa en el semestre (Regl. art. 65). */
  excusedOverflow: boolean;
}

/** La escalera del término por comité, para GH y para la cabecera de cada comité. */
export async function listCommitteeRepresentation(
  termId: string,
): Promise<CommitteeRepresentationSummary[]> {
  const [committees, representatives, rows] = await Promise.all([
    listCommitteesForSelection(),
    listRepresentatives(termId),
    getDb()
      .select()
      .from(committeeAssemblyAttendance)
      .where(eq(committeeAssemblyAttendance.termId, termId)),
  ]);
  return committees
    .map((committee) => {
      const mine = rows.filter((row) => row.committeeId === committee.id);
      const represented = mine.filter((row) => row.represented).length;
      const excused = mine.filter((row) => row.excused).length;
      const holder = (role: RepresentativeView["role"]) =>
        representatives.find((item) => item.committeeId === committee.id && item.role === role) ??
        null;
      const unexcused = mine.length - represented - excused;
      return {
        committeeId: committee.id,
        committeeName: committee.name,
        committeeSlug: committee.slug,
        primary: holder("TITULAR"),
        alternate: holder("SUPLENTE"),
        assemblies: mine.length,
        represented,
        unexcused,
        excused,
        ladder: representationLadder(unexcused),
        excusedOverflow: excused > MAX_EXCUSED_ABSENCES,
      };
    })
    .filter((item) => item.assemblies > 0 || item.primary !== null || item.alternate !== null)
    .sort((a, b) => a.committeeName.localeCompare(b.committeeName, "es"));
}
