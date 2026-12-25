import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { duplicateError } from "@/db/errors";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  competitionExtra,
  competitionExtraCriterion,
  competitionExtraScore,
  competitionPointEntry,
} from "../schema";
import type { CompetitionActor } from "./access";
import { dayField, idField, inCompetition, openCompetition, ownedTeam } from "./command-scope";
import {
  RUBRIC_MAX_SCORE,
  RUBRIC_MIN_SCORE,
  rubricPoints,
  rubricTotal,
  THE_CHALLENGE_RUBRIC,
} from "./rubric-pure";
import { extraDelta } from "./scoring-pure";

// --- Competencias extra y ajustes ----------------------------------------------------------------

export const EXTRA_KINDS = ["DIRECT", "THE_CHALLENGE_RUBRIC"] as const;

const extraInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  day: dayField,
  /** Puntos directos, o la rúbrica de The Challenge: 5 criterios y total × 10. */
  kind: z.enum(EXTRA_KINDS).default("DIRECT"),
});
type ExtraInput = z.input<typeof extraInputSchema>;

export async function createExtra(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: ExtraInput,
): Promise<{ id: string }> {
  await openCompetition(ctx, actor, competitionId);
  const input = extraInputSchema.parse(raw);
  const rubric = input.kind === "THE_CHALLENGE_RUBRIC" ? THE_CHALLENGE_RUBRIC : null;
  try {
    const row = await writtenRow(
      ctx.tx
        .insert(competitionExtra)
        .values({
          competitionId,
          name: input.name,
          day: input.day,
          rubricScale: rubric?.scale ?? null,
        })
        .returning({ id: competitionExtra.id }),
    );
    if (rubric) {
      await ctx.tx.insert(competitionExtraCriterion).values(
        rubric.criteria.map((criterion, orderIndex) => ({
          extraId: row.id,
          name: criterion.name,
          weight: criterion.weight,
          orderIndex,
        })),
      );
    }
    await ctx.audit({
      action: "competition.extra.create",
      entityType: "competition_extra",
      entityId: row.id,
      after: input,
    });
    return row;
  } catch (error) {
    throw duplicateError(
      error,
      "competition_extra_name_unique",
      t("T-2767", { nombre: input.name }),
      "name",
    );
  }
}

async function lockedExtra(ctx: CommandContext, competitionId: string, extraId: string) {
  return requireRow(
    ctx.tx
      .select()
      .from(competitionExtra)
      .where(inCompetition(competitionExtra, competitionId, extraId))
      .for("update"),
    t("T-2764"),
  );
}

/** Deja el total del equipo en la extra en `target` insertando solo la diferencia. */
async function applyExtraTotal(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  extra: typeof competitionExtra.$inferSelect,
  teamId: string,
  target: number,
): Promise<number> {
  const [current] = await ctx.tx
    .select({ total: sql<number>`coalesce(sum(${competitionPointEntry.points}), 0)::int` })
    .from(competitionPointEntry)
    .where(
      and(eq(competitionPointEntry.extraId, extra.id), eq(competitionPointEntry.teamId, teamId)),
    );
  const delta = extraDelta(current?.total ?? 0, target);
  if (delta === 0) return 0;
  await ctx.tx.insert(competitionPointEntry).values({
    competitionId,
    teamId,
    day: extra.day,
    kind: "EXTRA",
    points: delta,
    reason: extra.name,
    extraId: extra.id,
    createdById: actor.personId,
  });
  return delta;
}

const extraPointsSchema = z.object({
  extraId: idField,
  teamId: idField,
  total: z.coerce.number().int().min(-100_000).max(100_000),
});
type ExtraPointsInput = z.input<typeof extraPointsSchema>;

/** Los puntos de un equipo en una extra de puntos directos. Repetir la orden no suma dos veces. */
export async function setExtraPoints(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: ExtraPointsInput,
): Promise<{ delta: number }> {
  await openCompetition(ctx, actor, competitionId);
  const input = extraPointsSchema.parse(raw);
  const extra = await lockedExtra(ctx, competitionId, input.extraId);
  if (extra.rubricScale !== null) throw new DomainError(t("T-2899"));
  await ownedTeam(ctx, competitionId, input.teamId);
  const delta = await applyExtraTotal(ctx, actor, competitionId, extra, input.teamId, input.total);
  if (delta !== 0) {
    await ctx.audit({
      action: "competition.extra.points",
      entityType: "competition_extra",
      entityId: extra.id,
      after: { teamId: input.teamId, total: input.total, delta },
    });
  }
  return { delta };
}

const rubricScoresSchema = z.object({
  extraId: idField,
  teamId: idField,
  /** Una nota por criterio, en el orden de la rúbrica. */
  scores: z.array(z.coerce.number()).max(20),
});
type RubricScoresInput = z.input<typeof rubricScoresSchema>;

/** Las notas consolidadas de un equipo; sus puntos son el total por la escala. Hacen falta todas, y
 *  volver a guardar las mismas no suma dos veces. */
export async function setRubricScores(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: RubricScoresInput,
): Promise<{ total: number; points: number; delta: number }> {
  await openCompetition(ctx, actor, competitionId);
  const input = rubricScoresSchema.parse(raw);
  const extra = await lockedExtra(ctx, competitionId, input.extraId);
  if (extra.rubricScale === null) throw new DomainError(t("T-2764"));
  await ownedTeam(ctx, competitionId, input.teamId);
  const criteria = await ctx.tx
    .select()
    .from(competitionExtraCriterion)
    .where(eq(competitionExtraCriterion.extraId, extra.id))
    .orderBy(competitionExtraCriterion.orderIndex);
  const valid =
    input.scores.length === criteria.length &&
    input.scores.every(
      (score) => Number.isInteger(score) && score >= RUBRIC_MIN_SCORE && score <= RUBRIC_MAX_SCORE,
    );
  const total = valid ? rubricTotal(criteria, input.scores) : null;
  if (total === null) throw new DomainError(t("T-2898"), "scores");
  for (const [index, criterion] of criteria.entries()) {
    const score = input.scores[index] as number;
    await ctx.tx
      .insert(competitionExtraScore)
      .values({
        criterionId: criterion.id,
        teamId: input.teamId,
        score,
        recordedById: actor.personId,
      })
      .onConflictDoUpdate({
        target: [competitionExtraScore.criterionId, competitionExtraScore.teamId],
        set: { score, recordedById: actor.personId },
      });
  }
  const points = rubricPoints(total, extra.rubricScale);
  const delta = await applyExtraTotal(ctx, actor, competitionId, extra, input.teamId, points);
  await ctx.audit({
    action: "competition.extra.rubric",
    entityType: "competition_extra",
    entityId: extra.id,
    after: { teamId: input.teamId, scores: input.scores, total, points, delta },
  });
  return { total, points, delta };
}

const adjustmentInputSchema = z.object({
  teamId: idField,
  day: dayField,
  points: z.coerce
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((value) => value !== 0),
  reason: z.string().trim().min(2).max(200),
});
type AdjustmentInput = z.input<typeof adjustmentInputSchema>;

/** Un ajuste manual con motivo; nunca se edita una fila del libro (ADR-007). */
export async function addAdjustment(
  ctx: CommandContext,
  actor: CompetitionActor,
  competitionId: string,
  raw: AdjustmentInput,
): Promise<{ id: string }> {
  await openCompetition(ctx, actor, competitionId);
  const parsed = adjustmentInputSchema.safeParse(raw);
  if (!parsed.success) throw new DomainError(t("T-2789"), "reason");
  const input = parsed.data;
  await ownedTeam(ctx, competitionId, input.teamId);
  const row = await writtenRow(
    ctx.tx
      .insert(competitionPointEntry)
      .values({
        competitionId,
        teamId: input.teamId,
        day: input.day,
        kind: "ADJUSTMENT",
        points: input.points,
        reason: input.reason,
        createdById: actor.personId,
      })
      .returning({ id: competitionPointEntry.id }),
  );
  await ctx.audit({
    action: "competition.adjustment",
    entityType: "competition_point_entry",
    entityId: row.id,
    after: input,
  });
  return row;
}
