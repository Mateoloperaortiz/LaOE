import { and, eq, getTableColumns, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { shortAdvisoryLock } from "@/db/locks";
import { checkIn, committeeParticipation, occasion } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import type { MembershipRef } from "./check-in-pure";
import { meanRate, rawRate, round4, smoothedRate } from "./ledger-pure";
import type { OccasionStatus } from "./occasion-pure";

// Score de comité por ocasión (ADR-009, ADR-024, ADR-035). Corre por outbox con clave por ocasión y
// advisory lock, en su propia transacción; los elegibles llegan de `people` ya leídos.

interface TermCommitteeMember {
  personId: string;
  committeeId: string;
  status: MembershipRef["status"];
  joinedAt: Date | null;
  leftAt: Date | null;
}

type CommitteeParticipationRow = typeof committeeParticipation.$inferSelect;

/**
 * Elegibles por comité: activos con pertenencia viva al empezar la ocasión (ADR-005): quien entró
 * después o salió antes de `startsAt` no cuenta en el denominador.
 */
export function eligibleByCommittee(
  roster: ReadonlyArray<TermCommitteeMember>,
  startsAt: Date,
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const member of roster) {
    if (
      member.status !== "ACTIVE" ||
      (member.joinedAt && member.joinedAt > startsAt) ||
      (member.leftAt && member.leftAt <= startsAt)
    ) {
      continue;
    }
    const set = map.get(member.committeeId) ?? new Set<string>();
    set.add(member.personId);
    map.set(member.committeeId, set);
  }
  return map;
}

/**
 * Recalcula el score de la ocasión: una fila por comité con elegibles; con la ocasión cerrada el
 * denominador queda congelado y solo cambian los presentes. Devuelve cuántas filas quedaron.
 */
export async function recomputeOccasionScore(
  occasionId: string,
  roster: ReadonlyArray<TermCommitteeMember>,
  shrinkK: number,
): Promise<number> {
  const now = new Date();
  return getDb().transaction(async (tx) => {
    await shortAdvisoryLock(tx, `score:${occasionId}`);
    const [row] = await tx.select().from(occasion).where(eq(occasion.id, occasionId)).limit(1);
    if (!row || row.points === 0) {
      return 0;
    }
    const approved = await tx
      .select({ personId: checkIn.personId })
      .from(checkIn)
      .where(and(eq(checkIn.occasionId, occasionId), approvedCompleteAttendanceCondition()));
    const present = new Set(approved.map((item) => item.personId));
    const existing = await tx
      .select()
      .from(committeeParticipation)
      .where(eq(committeeParticipation.occasionId, occasionId));
    const frozenById = new Map(
      existing.filter((item) => item.frozenAt !== null).map((item) => [item.committeeId, item]),
    );
    const eligible = eligibleByCommittee(roster, row.startsAt);
    const committeeIds = new Set([...eligible.keys(), ...frozenById.keys()]);
    const computed = [...committeeIds].flatMap((committeeId) => {
      const members = [...(eligible.get(committeeId) ?? [])];
      const frozen = frozenById.get(committeeId);
      const total = frozen ? frozen.eligible : members.length;
      if (total === 0) {
        return [];
      }
      return {
        committeeId,
        eligible: total,
        present: members.filter((personId) => present.has(personId)).length,
        frozenAt: frozen?.frozenAt ?? (row.status === "CLOSED" ? now : null),
      };
    });
    const mu = meanRate(computed.map((item) => rawRate(item.present, item.eligible)));
    const keep = new Set(computed.map((item) => item.committeeId));
    const stale = existing.filter((item) => !keep.has(item.committeeId)).map((item) => item.id);
    if (stale.length > 0) {
      await tx.delete(committeeParticipation).where(inArray(committeeParticipation.id, stale));
    }
    for (const item of computed) {
      const values = {
        occasionId,
        committeeId: item.committeeId,
        termId: row.termId,
        eligible: item.eligible,
        present: item.present,
        rate: round4(rawRate(item.present, item.eligible)),
        smoothedRate: round4(smoothedRate(item.present, item.eligible, mu, shrinkK)),
        frozenAt: item.frozenAt,
        computedAt: now,
      };
      await tx
        .insert(committeeParticipation)
        .values(values)
        .onConflictDoUpdate({
          target: [committeeParticipation.occasionId, committeeParticipation.committeeId],
          set: values,
        });
    }
    return computed.length;
  });
}

export async function listOccasionScores(occasionId: string): Promise<CommitteeParticipationRow[]> {
  return getDb()
    .select()
    .from(committeeParticipation)
    .where(eq(committeeParticipation.occasionId, occasionId));
}

interface CommitteeOccasionScore extends CommitteeParticipationRow {
  occasionTitle: string;
  occasionStartsAt: Date;
  occasionStatus: OccasionStatus;
}

/** Las ocasiones con puntos del término vistas desde un comité (vista de líder). */
export async function listCommitteeScores(
  committeeId: string,
  termId: string,
): Promise<CommitteeOccasionScore[]> {
  return getDb()
    .select({
      ...getTableColumns(committeeParticipation),
      occasionTitle: occasion.title,
      occasionStartsAt: occasion.startsAt,
      occasionStatus: occasion.status,
    })
    .from(committeeParticipation)
    .innerJoin(occasion, eq(occasion.id, committeeParticipation.occasionId))
    .where(
      and(
        eq(committeeParticipation.committeeId, committeeId),
        eq(committeeParticipation.termId, termId),
      ),
    )
    .orderBy(occasion.startsAt);
}
