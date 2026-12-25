import { createId } from "@paralleldrive/cuid2";
import { and, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { writtenRow } from "@/db/rows";
import { type CommandContext, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { requireConfig } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { badgeDefinition, challenge, challengeParticipation, checkIn, occasion } from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import { type BadgeRow, emitUnlocked, insertAchievement } from "./badges";
import { grantBoosterForAchievement } from "./boosters";

const specialBadgeInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).default(""),
  specialChallengeId: z.string().trim().min(1).nullable().default(null),
  specialOccasionId: z.string().trim().min(1).nullable().default(null),
});
export type SpecialBadgeInput = z.infer<typeof specialBadgeInputSchema>;

async function approvedAttendees(ctx: CommandContext, occasionId: string): Promise<string[]> {
  const rows = await ctx.tx
    .select({ personId: checkIn.personId })
    .from(checkIn)
    .where(and(eq(checkIn.occasionId, occasionId), approvedCompleteAttendanceCondition()));
  return rows.map((row) => row.personId);
}

/**
 * Una edición especial: se vincula a una ocasión o a un reto, no se recalcula y se otorga a los
 * asistentes aprobados o a quienes lo completen.
 */
export async function createSpecialBadge(
  ctx: CommandContext,
  input: SpecialBadgeInput,
  context: { termId: string },
): Promise<{ id: string }> {
  const parsed = specialBadgeInputSchema.parse(input);
  if ((parsed.specialChallengeId === null) === (parsed.specialOccasionId === null)) {
    throw new DomainError(t("T-032"));
  }
  const row = await writtenRow(
    ctx.tx
      .insert(badgeDefinition)
      .values({
        code: `SPECIAL_${createId().toUpperCase()}`,
        family: "SPECIAL",
        level: 1,
        name: parsed.name,
        description: parsed.description,
        specialChallengeId: parsed.specialChallengeId,
        specialOccasionId: parsed.specialOccasionId,
        termId: context.termId,
        createdById: ctx.actor.personId,
      })
      .returning(),
  );
  await ctx.audit({
    action: "badge.created",
    entityType: "badge_definition",
    entityId: row.id,
    before: null,
    after: {
      code: row.code,
      name: row.name,
      specialChallengeId: row.specialChallengeId,
      specialOccasionId: row.specialOccasionId,
      termId: row.termId,
    },
  });
  await awardExistingFacts(ctx, row);
  return { id: row.id };
}

/** Si el objetivo ya produjo sus hechos (ocasión cerrada o reto con completados), otorga de inmediato. */
async function awardExistingFacts(ctx: CommandContext, badge: BadgeRow): Promise<void> {
  if (badge.specialOccasionId) {
    const [linked] = await ctx.tx
      .select()
      .from(occasion)
      .where(eq(occasion.id, badge.specialOccasionId))
      .limit(1);
    if (linked?.status === "CLOSED") {
      await awardSpecialBadge(ctx, badge.id, await approvedAttendees(ctx, linked.id), {
        sourceKind: "OCCASION",
        sourceRef: linked.id,
        at: linked.startsAt,
      });
    }
  } else if (badge.specialChallengeId) {
    const completed = await ctx.tx
      .select({ personId: challengeParticipation.personId })
      .from(challengeParticipation)
      .where(
        and(
          eq(challengeParticipation.challengeId, badge.specialChallengeId),
          eq(challengeParticipation.status, "COMPLETED"),
        ),
      );
    if (completed.length > 0) {
      await awardSpecialBadge(
        ctx,
        badge.id,
        completed.map((item) => item.personId),
        { sourceKind: "CHALLENGE", sourceRef: badge.specialChallengeId, at: new Date() },
      );
    }
  }
}

interface SpecialSource {
  sourceKind: "OCCASION" | "CHALLENGE";
  sourceRef: string;
  at: Date;
}

async function termOfSource(ctx: CommandContext, source: SpecialSource): Promise<string | null> {
  const table = source.sourceKind === "OCCASION" ? occasion : challenge;
  const [linked] = await ctx.tx
    .select({ termId: table.termId })
    .from(table)
    .where(eq(table.id, source.sourceRef))
    .limit(1);
  return linked?.termId ?? null;
}

/**
 * Otorga una edición especial a cada persona, idempotente por el único parcial. Devuelve cuántos
 * logros nuevos escribió.
 */
async function awardSpecialBadge(
  ctx: CommandContext,
  badgeId: string,
  personIds: string[],
  source: SpecialSource,
): Promise<number> {
  if (!(await requireConfig("gamification.enabled"))) {
    return 0;
  }
  const [badge] = await ctx.tx
    .select()
    .from(badgeDefinition)
    .where(eq(badgeDefinition.id, badgeId))
    .limit(1);
  if (!badge?.active) {
    return 0;
  }
  const termId = badge.termId ?? (await termOfSource(ctx, source));
  let awarded = 0;
  for (const personId of personIds) {
    const inserted = await insertAchievement(ctx, {
      personId,
      badgeId: badge.id,
      unlockedAt: source.at,
      termId,
      sourceKind: source.sourceKind,
      sourceRef: source.sourceRef,
      historical: false,
    });
    if (!inserted) {
      continue;
    }
    awarded += 1;
    const booster = termId
      ? await grantBoosterForAchievement(ctx, {
          personId,
          termId,
          achievementId: inserted.id,
          level: badge.level,
        })
      : null;
    const boosterKind = booster?.kind ?? null;
    await emitUnlocked(ctx, inserted, badge, boosterKind);
    await ctx.audit({
      action: "achievement.unlocked",
      entityType: "achievement",
      entityId: inserted.id,
      before: null,
      after: {
        badgeId: badge.id,
        code: badge.code,
        level: badge.level,
        sourceKind: source.sourceKind,
        sourceRef: source.sourceRef,
        boosterKind,
      },
    });
  }
  return awarded;
}

function activeSpecials(ctx: CommandContext, target: SQL): Promise<BadgeRow[]> {
  return ctx.tx
    .select()
    .from(badgeDefinition)
    .where(and(eq(badgeDefinition.family, "SPECIAL"), target, eq(badgeDefinition.active, true)));
}

/** Ediciones especiales de una ocasión que acaba de cerrar: una por asistente aprobado. */
export async function awardSpecialBadgesForOccasion(occasionId: string): Promise<number> {
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    const specials = await activeSpecials(ctx, eq(badgeDefinition.specialOccasionId, occasionId));
    if (specials.length === 0) {
      return 0;
    }
    const [linked] = await ctx.tx
      .select()
      .from(occasion)
      .where(eq(occasion.id, occasionId))
      .limit(1);
    if (!linked) {
      return 0;
    }
    const attendees = await approvedAttendees(ctx, occasionId);
    const source: SpecialSource = {
      sourceKind: "OCCASION",
      sourceRef: occasionId,
      at: linked.startsAt,
    };
    let awarded = 0;
    for (const badge of specials) {
      awarded += await awardSpecialBadge(ctx, badge.id, attendees, source);
    }
    return awarded;
  });
}

/** Ediciones especiales de un reto que la persona acaba de completar. */
export async function awardSpecialBadgesForChallenge(
  challengeId: string,
  personId: string,
): Promise<number> {
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    const specials = await activeSpecials(ctx, eq(badgeDefinition.specialChallengeId, challengeId));
    let awarded = 0;
    for (const badge of specials) {
      awarded += await awardSpecialBadge(ctx, badge.id, [personId], {
        sourceKind: "CHALLENGE",
        sourceRef: challengeId,
        at: new Date(),
      });
    }
    return awarded;
  });
}
