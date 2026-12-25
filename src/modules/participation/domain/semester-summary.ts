import { and, count, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  achievement,
  challenge,
  challengeParticipation,
  checkIn,
  occasion,
  pointEntry,
} from "../schema";
import { sumPoints } from "./ledger";
import { ghPointCondition } from "./ledger-classification";
import { countPlayedGames } from "./played-games";

// «Tu semestre en la OE» (ADR-173): lo que una persona hizo en un semestre, contado desde lo que ya
// guarda la casa. Solo números de ella: nada se compara con nadie.

interface SemesterSummary {
  attended: number;
  points: number;
  challenges: number;
  badges: number;
  games: number;
}

export async function semesterSummaryFor(
  personId: string,
  termId: string,
): Promise<SemesterSummary> {
  const db = getDb();
  const readNumber = async (query: Promise<Array<{ n: number }>>) => (await query)[0]?.n ?? 0;
  const [attended, points, challenges, badges, games] = await Promise.all([
    readNumber(
      db
        .select({ n: count() })
        .from(checkIn)
        .innerJoin(occasion, eq(occasion.id, checkIn.occasionId))
        .where(
          and(
            eq(checkIn.personId, personId),
            eq(occasion.termId, termId),
            eq(checkIn.status, "APPROVED"),
          ),
        ),
    ),
    sumPoints(
      db,
      and(
        eq(pointEntry.personId, personId),
        eq(pointEntry.termId, termId),
        ghPointCondition,
        sql`${pointEntry.points} > 0`,
      ),
    ),
    readNumber(
      db
        .select({ n: count() })
        .from(challengeParticipation)
        .innerJoin(challenge, eq(challenge.id, challengeParticipation.challengeId))
        .where(
          and(
            eq(challengeParticipation.personId, personId),
            eq(challenge.termId, termId),
            eq(challengeParticipation.status, "COMPLETED"),
          ),
        ),
    ),
    db.$count(achievement, and(eq(achievement.personId, personId), eq(achievement.termId, termId))),
    countPlayedGames((game) => and(eq(game.personId, personId), eq(game.termId, termId))),
  ]);
  return { attended, points, challenges, badges, games };
}
