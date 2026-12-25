import { and, count, eq, isNotNull, type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { getDb } from "@/db/client";
import {
  achievement,
  challenge,
  challengeParticipation,
  checkIn,
  colorRun,
  occasion,
  panalGame,
  pointEntry,
  sudokuRun,
  wordleGame,
} from "../schema";
import { ghPointCondition } from "./ledger-classification";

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
  const countWhere = (table: PgTable, ...conditions: SQL[]) =>
    readNumber(
      db
        .select({ n: count() })
        .from(table)
        .where(and(...conditions)),
    );
  const [attended, points, challenges, badges, wordle, sudoku, color, panal] = await Promise.all([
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
    readNumber(
      db
        .select({ n: sql<number>`coalesce(sum(${pointEntry.points}), 0)::int` })
        .from(pointEntry)
        .where(
          and(
            eq(pointEntry.personId, personId),
            eq(pointEntry.termId, termId),
            ghPointCondition,
            sql`${pointEntry.points} > 0`,
          ),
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
    countWhere(achievement, eq(achievement.personId, personId), eq(achievement.termId, termId)),
    countWhere(
      wordleGame,
      eq(wordleGame.personId, personId),
      eq(wordleGame.termId, termId),
      isNotNull(wordleGame.completedAt),
    ),
    countWhere(
      sudokuRun,
      eq(sudokuRun.personId, personId),
      eq(sudokuRun.termId, termId),
      isNotNull(sudokuRun.finishedAt),
    ),
    countWhere(
      colorRun,
      eq(colorRun.personId, personId),
      eq(colorRun.termId, termId),
      isNotNull(colorRun.finishedAt),
    ),
    countWhere(panalGame, eq(panalGame.personId, personId), eq(panalGame.termId, termId)),
  ]);
  return { attended, points, challenges, badges, games: wordle + sudoku + color + panal };
}
