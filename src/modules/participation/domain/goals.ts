import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { getDb } from "@/db/client";
import { type Page, type PageRequest, readPage, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { APP_TIME_ZONE, addDays, atHourIn } from "@/shared/lib/dates-pure";
import { DomainError } from "@/shared/lib/errors";
import {
  challengeParticipation,
  checkIn,
  collectiveGoal,
  colorRun,
  occasion,
  panalGame,
  sudokuRun,
  wordleGame,
} from "../schema";

// Metas colectivas (ADR-177): suman lo de todos, sin nombres, y celebran al cumplirse sin dar puntos.

export const COLLECTIVE_GOAL_METRICS = ["CHECKINS", "CHALLENGES", "GAMES"] as const;
type CollectiveGoalMetric = (typeof COLLECTIVE_GOAL_METRICS)[number];

export type CollectiveGoalRow = typeof collectiveGoal.$inferSelect;

interface GoalProgress extends CollectiveGoalRow {
  progress: number;
  done: boolean;
}

/** Lo sumado en una meta: el conteo de su métrica en su rango de días, en la hora de la OE. */
async function progressOf(goal: CollectiveGoalRow): Promise<number> {
  const db = getDb();
  const from = atHourIn(APP_TIME_ZONE, goal.startsOn, 0);
  const to = atHourIn(APP_TIME_ZONE, addDays(goal.endsOn, 1), 0);
  if (goal.metric === "CHECKINS") {
    const [row] = await db
      .select({ n: count() })
      .from(checkIn)
      .innerJoin(occasion, eq(occasion.id, checkIn.occasionId))
      .where(
        and(
          eq(checkIn.status, "APPROVED"),
          gte(occasion.startsAt, from),
          lt(occasion.startsAt, to),
          goal.committeeId ? eq(occasion.committeeId, goal.committeeId) : undefined,
        ),
      );
    return row?.n ?? 0;
  }
  if (goal.metric === "CHALLENGES") {
    return db.$count(
      challengeParticipation,
      and(
        eq(challengeParticipation.status, "COMPLETED"),
        gte(challengeParticipation.submittedAt, from),
        lt(challengeParticipation.submittedAt, to),
      ),
    );
  }
  const inDays = (day: AnyPgColumn) => and(gte(day, goal.startsOn), lte(day, goal.endsOn));
  const played = await Promise.all([
    db.$count(wordleGame, and(inDays(wordleGame.day), isNotNull(wordleGame.completedAt))),
    db.$count(sudokuRun, and(inDays(sudokuRun.day), isNotNull(sudokuRun.finishedAt))),
    db.$count(colorRun, and(inDays(colorRun.day), isNotNull(colorRun.finishedAt))),
    db.$count(panalGame, inDays(panalGame.day)),
  ]);
  return played.reduce((sum, n) => sum + n, 0);
}

/**
 * Las metas en curso hoy de la OE y de estos comités, con su avance, de la más cercana a cumplirse a la
 * más lejana; las cumplidas al final.
 */
export async function listActiveGoals(
  committeeIds: string[],
  today: string,
): Promise<GoalProgress[]> {
  const goals = await getDb()
    .select()
    .from(collectiveGoal)
    .where(
      and(
        lte(collectiveGoal.startsOn, today),
        gte(collectiveGoal.endsOn, today),
        committeeIds.length > 0
          ? or(
              isNull(collectiveGoal.committeeId),
              inArray(collectiveGoal.committeeId, committeeIds),
            )
          : isNull(collectiveGoal.committeeId),
      ),
    );
  const withProgress = await Promise.all(
    goals.map(async (goal) => {
      const progress = await progressOf(goal);
      return { ...goal, progress, done: progress >= goal.target };
    }),
  );
  return withProgress.sort(
    (a, b) => Number(a.done) - Number(b.done) || b.progress / b.target - a.progress / a.target,
  );
}

export interface GoalInput {
  title: string;
  metric: CollectiveGoalMetric;
  target: number;
  committeeId?: string | undefined;
  startsOn: string;
  endsOn: string;
}

/** Una meta de un comité solo cuenta asistencias: los retos y las partidas no tienen comité. */
function assertGoalScope(input: GoalInput): void {
  if (input.committeeId && input.metric !== "CHECKINS") {
    throw new DomainError(t("T-4991"), "metric");
  }
}

export async function createGoal(ctx: CommandContext, input: GoalInput): Promise<{ id: string }> {
  assertGoalScope(input);
  const row = await writtenRow(
    ctx.tx
      .insert(collectiveGoal)
      .values({ ...input, committeeId: input.committeeId ?? null })
      .returning({ id: collectiveGoal.id }),
  );
  await ctx.audit({
    action: "collective-goal.created",
    entityType: "collective_goal",
    entityId: row.id,
    after: input,
  });
  return row;
}

export async function updateGoal(ctx: CommandContext, id: string, input: GoalInput): Promise<void> {
  assertGoalScope(input);
  await requireRow(
    ctx.tx
      .update(collectiveGoal)
      .set({ ...input, committeeId: input.committeeId ?? null, updatedAt: new Date() })
      .where(eq(collectiveGoal.id, id))
      .returning({ id: collectiveGoal.id }),
  );
  await ctx.audit({
    action: "collective-goal.updated",
    entityType: "collective_goal",
    entityId: id,
    after: input,
  });
}

export async function listGoals(params: PageRequest): Promise<Page<CollectiveGoalRow>> {
  return readPage(
    params,
    getDb().select().from(collectiveGoal).orderBy(desc(collectiveGoal.startsOn)),
    getDb().$count(collectiveGoal),
  );
}

export async function getGoal(id: string): Promise<CollectiveGoalRow | null> {
  const [row] = await getDb().select().from(collectiveGoal).where(eq(collectiveGoal.id, id));
  return row ?? null;
}
