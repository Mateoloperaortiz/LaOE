import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  competitionBase,
  competitionMatchup,
  competitionResult,
  competitionRotation,
  competitionStaff,
} from "../schema";
import { baseCrew } from "./crew-reads";
import { type JudgeMatchupPowers, judgePowers } from "./powers-reads";
import type { Day } from "./schedule-pure";
import { getLiveRotations, type RotationView } from "./schedule-reads";
import { judgeNudges } from "./tracking-pure";

/** Las rotaciones cerradas que quedaron sin el resultado de unas bases, para el aviso del líder. */
async function listJudgeDebts(
  baseIds: string[],
): Promise<Array<{ matchupId: string; day: Day; number: number; baseName: string }>> {
  if (baseIds.length === 0) return [];
  return getDb()
    .select({
      matchupId: competitionMatchup.id,
      day: competitionRotation.day,
      number: competitionRotation.number,
      baseName: competitionBase.name,
    })
    .from(competitionMatchup)
    .innerJoin(competitionRotation, eq(competitionRotation.id, competitionMatchup.rotationId))
    .innerJoin(competitionBase, eq(competitionBase.id, competitionMatchup.baseId))
    .leftJoin(
      competitionResult,
      and(
        eq(competitionResult.matchupId, competitionMatchup.id),
        isNull(competitionResult.supersededAt),
      ),
    )
    .where(
      and(
        inArray(competitionMatchup.baseId, baseIds),
        eq(competitionRotation.status, "CLOSED"),
        isNull(competitionResult.id),
      ),
    )
    .orderBy(asc(competitionRotation.day), asc(competitionRotation.number));
}

/** Lo que ve un juez de sus bases en la rotación en curso: los enfrentamientos con sus poderes, el
 *  aviso cuando le falta registrar y las rotaciones cerradas sin su resultado (ADR-105). */
export async function judgeView(competitionId: string, personId: string) {
  const db = getDb();
  const own = await db
    .select({ baseId: competitionStaff.baseId })
    .from(competitionStaff)
    .where(
      and(
        eq(competitionStaff.competitionId, competitionId),
        eq(competitionStaff.personId, personId),
      ),
    );
  const baseIds = own.flatMap((row) => (row.baseId ? [row.baseId] : []));
  const bases = baseIds.length
    ? await db.select().from(competitionBase).where(inArray(competitionBase.id, baseIds))
    : [];
  const crew = await baseCrew(baseIds);
  const { current, next } = await getLiveRotations(competitionId);
  const mine = (rotation: RotationView | null) =>
    rotation ? rotation.matchups.filter((matchup) => baseIds.includes(matchup.base.id)) : [];
  const currentMatchups = mine(current);
  const powers: Map<string, JudgeMatchupPowers> = current
    ? await judgePowers(
        current,
        currentMatchups.map((matchup) => ({
          id: matchup.id,
          baseKind: matchup.base.kind,
          teamAId: matchup.teamA.id,
          teamBId: matchup.teamB.id,
        })),
      )
    : new Map();
  const nudges = current
    ? judgeNudges(
        current.matchups.map((matchup) => ({
          id: matchup.id,
          baseId: matchup.base.id,
          recorded: matchup.outcome !== null,
        })),
        baseIds,
      )
    : [];
  const debts = await listJudgeDebts(baseIds);
  return {
    bases,
    current,
    currentMatchups,
    nextMatchups: mine(next),
    powers,
    crew,
    nudges,
    debts,
  };
}
