import { and, asc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import type { BadgeFamily } from "../gamification-types";
import { challenge, challengeParticipation, checkIn, occasion, wordleGame } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import { isVoluntaryOccasion } from "./gamification-pure";

export interface BadgeFact {
  at: Date;
  termId: string;
  sourceKind: "CHECKIN" | "CHALLENGE" | "WORDLE";
  sourceRef: string;
  label: string;
}

export type FactFamily = Exclude<BadgeFamily, "SPECIAL">;

export const FACT_FAMILIES: readonly FactFamily[] = [
  "EN_PARCHE",
  "EXPLORADOR",
  "RELAMPAGO",
  "PALABRA_A_PALABRA",
];

async function attendanceFacts(
  personId: string,
  exec: Executor,
): Promise<Pick<Record<FactFamily, BadgeFact[]>, "EN_PARCHE" | "EXPLORADOR">> {
  const attended = await exec
    .select({
      checkInId: checkIn.id,
      at: checkIn.at,
      termId: occasion.termId,
      committeeId: occasion.committeeId,
      kind: occasion.kind,
      category: occasion.category,
      label: occasion.title,
    })
    .from(checkIn)
    .innerJoin(occasion, eq(occasion.id, checkIn.occasionId))
    .where(and(eq(checkIn.personId, personId), approvedCompleteAttendanceCondition()))
    .orderBy(asc(checkIn.at));
  const voluntaryFacts: BadgeFact[] = [];
  const distinctCommitteeFacts: BadgeFact[] = [];
  const committeesSeen = new Set<string>();
  for (const row of attended.filter(isVoluntaryOccasion)) {
    const fact: BadgeFact = {
      at: row.at,
      termId: row.termId,
      sourceKind: "CHECKIN",
      sourceRef: row.checkInId,
      label: row.label,
    };
    voluntaryFacts.push(fact);
    if (row.committeeId && !committeesSeen.has(row.committeeId)) {
      committeesSeen.add(row.committeeId);
      distinctCommitteeFacts.push(fact);
    }
  }
  return { EN_PARCHE: voluntaryFacts, EXPLORADOR: distinctCommitteeFacts };
}

async function challengeFacts(personId: string, exec: Executor): Promise<BadgeFact[]> {
  const rows = await exec
    .select({
      participationId: challengeParticipation.id,
      at: challengeParticipation.decidedAt,
      submittedAt: challengeParticipation.submittedAt,
      termId: challenge.termId,
      label: challenge.title,
    })
    .from(challengeParticipation)
    .innerJoin(challenge, eq(challenge.id, challengeParticipation.challengeId))
    .where(
      and(
        eq(challengeParticipation.personId, personId),
        eq(challengeParticipation.status, "COMPLETED"),
      ),
    )
    .orderBy(asc(challengeParticipation.decidedAt), asc(challengeParticipation.submittedAt));
  return rows.map((row) => ({
    at: row.at ?? row.submittedAt,
    termId: row.termId,
    sourceKind: "CHALLENGE",
    sourceRef: row.participationId,
    label: row.label,
  }));
}

async function wordleFacts(personId: string, exec: Executor): Promise<BadgeFact[]> {
  const rows = await exec
    .select({
      gameId: wordleGame.id,
      at: wordleGame.completedAt,
      termId: wordleGame.termId,
      day: wordleGame.day,
    })
    .from(wordleGame)
    .where(
      and(
        eq(wordleGame.personId, personId),
        eq(wordleGame.status, "WON"),
        isNotNull(wordleGame.completedAt),
      ),
    )
    .orderBy(asc(wordleGame.completedAt));
  return rows.flatMap(({ gameId, at, termId, day }) =>
    at ? [{ at, termId, sourceKind: "WORDLE", sourceRef: gameId, label: day }] : [],
  );
}

/**
 * Los hechos que sostienen cada familia, de todos los términos (las asistencias importadas de
 * GHPOINTS cuentan; las entradas LEGACY del ledger nunca fueron un hecho).
 */
export async function badgeFactsFor(
  personId: string,
  exec: Executor = getDb(),
): Promise<Record<FactFamily, BadgeFact[]>> {
  return {
    ...(await attendanceFacts(personId, exec)),
    RELAMPAGO: await challengeFacts(personId, exec),
    PALABRA_A_PALABRA: await wordleFacts(personId, exec),
  };
}
