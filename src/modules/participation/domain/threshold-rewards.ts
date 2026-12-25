import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  type Page,
  type PageRequest,
  readPage,
  requireFound,
  requireRow,
  writtenRow,
} from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { thresholdReward, thresholdRewardClaim } from "../schema";
import { balanceFor } from "./ledger";

// Recompensas por umbral (ADR-177). Reclamar una recompensa no gasta ni toca el libro de puntos.

export type ThresholdRewardRow = typeof thresholdReward.$inferSelect;

interface RewardView extends ThresholdRewardRow {
  claimedAt: Date | null;
  deliveredAt: Date | null;
}

/** Las recompensas del semestre, de la de menos puntos a la de más, con lo que la persona reclamó. */
export async function listThresholdRewardsFor(
  personId: string,
  termId: string,
): Promise<RewardView[]> {
  const rows = await getDb()
    .select({ reward: thresholdReward, claim: thresholdRewardClaim })
    .from(thresholdReward)
    .leftJoin(
      thresholdRewardClaim,
      and(
        eq(thresholdRewardClaim.rewardId, thresholdReward.id),
        eq(thresholdRewardClaim.personId, personId),
      ),
    )
    .where(eq(thresholdReward.termId, termId))
    .orderBy(thresholdReward.points);
  return rows.map((row) => ({
    ...row.reward,
    claimedAt: row.claim?.claimedAt ?? null,
    deliveredAt: row.claim?.deliveredAt ?? null,
  }));
}

async function claimReward(ctx: CommandContext, rewardId: string): Promise<void> {
  const personId = requireFound(ctx.actor.personId);
  const reward = await requireRow(
    ctx.tx.select().from(thresholdReward).where(eq(thresholdReward.id, rewardId)),
  );
  if ((await balanceFor(personId, reward.termId)) < reward.points) {
    throw new DomainError(t("T-4980"));
  }
  const inserted = await ctx.tx
    .insert(thresholdRewardClaim)
    .values({ rewardId, personId })
    .onConflictDoNothing()
    .returning({ id: thresholdRewardClaim.id });
  if (inserted.length === 0) throw new DomainError(t("T-4981"));
  await ctx.audit({
    action: "threshold-reward.claimed",
    entityType: "threshold_reward",
    entityId: rewardId,
    after: { points: reward.points },
  });
}

/** Reclamar una recompensa alcanzada: deja la entrega pendiente, sin gastar puntos. */
export function claimThresholdRewardAs(actor: Actor, rewardId: string): Promise<void> {
  return runCommand(actor, (ctx) => claimReward(ctx, rewardId));
}

/** Marcar una entrega como hecha, desde la Operación. */
export async function markThresholdRewardDelivered(
  ctx: CommandContext,
  claimId: string,
): Promise<void> {
  await requireRow(
    ctx.tx
      .update(thresholdRewardClaim)
      .set({ deliveredAt: new Date() })
      .where(and(eq(thresholdRewardClaim.id, claimId), isNull(thresholdRewardClaim.deliveredAt)))
      .returning({ id: thresholdRewardClaim.id }),
  );
  await ctx.audit({
    action: "threshold-reward.delivered",
    entityType: "threshold_reward_claim",
    entityId: claimId,
  });
}

export interface ThresholdRewardClaimRow {
  id: string;
  personId: string;
  rewardTitle: string;
  points: number;
  claimedAt: Date;
  deliveredAt: Date | null;
}

function claimRows() {
  return getDb()
    .select({
      id: thresholdRewardClaim.id,
      personId: thresholdRewardClaim.personId,
      rewardTitle: thresholdReward.title,
      points: thresholdReward.points,
      claimedAt: thresholdRewardClaim.claimedAt,
      deliveredAt: thresholdRewardClaim.deliveredAt,
    })
    .from(thresholdRewardClaim)
    .innerJoin(thresholdReward, eq(thresholdReward.id, thresholdRewardClaim.rewardId));
}

/** Las entregas por hacer y hechas, para el kit del admin. */
export async function listThresholdRewardClaims(
  params: PageRequest & { pending: boolean | null },
): Promise<Page<ThresholdRewardClaimRow>> {
  const { deliveredAt } = thresholdRewardClaim;
  const byPending = params.pending ? isNull(deliveredAt) : isNotNull(deliveredAt);
  const where = params.pending === null ? undefined : byPending;
  return readPage(
    params,
    claimRows().where(where).orderBy(desc(thresholdRewardClaim.claimedAt)),
    getDb().$count(thresholdRewardClaim, where),
  );
}

export async function getThresholdRewardClaim(id: string): Promise<ThresholdRewardClaimRow | null> {
  const [row] = await claimRows().where(eq(thresholdRewardClaim.id, id));
  return row ?? null;
}

export interface ThresholdRewardInput {
  termId: string;
  points: number;
  title: string;
  description?: string | undefined;
}

export async function createThresholdReward(
  ctx: CommandContext,
  input: ThresholdRewardInput,
): Promise<{ id: string }> {
  const row = await writtenRow(
    ctx.tx
      .insert(thresholdReward)
      .values({ ...input, description: input.description ?? "" })
      .returning({ id: thresholdReward.id }),
  );
  await ctx.audit({
    action: "threshold-reward.created",
    entityType: "threshold_reward",
    entityId: row.id,
    after: input,
  });
  return row;
}

export async function updateThresholdReward(
  ctx: CommandContext,
  id: string,
  input: ThresholdRewardInput,
): Promise<void> {
  await requireRow(
    ctx.tx
      .update(thresholdReward)
      .set({ ...input, description: input.description ?? "", updatedAt: new Date() })
      .where(eq(thresholdReward.id, id))
      .returning({ id: thresholdReward.id }),
  );
  await ctx.audit({
    action: "threshold-reward.updated",
    entityType: "threshold_reward",
    entityId: id,
    after: input,
  });
}

export async function listThresholdRewards(params: PageRequest): Promise<Page<ThresholdRewardRow>> {
  return readPage(
    params,
    getDb().select().from(thresholdReward).orderBy(desc(thresholdReward.createdAt)),
    getDb().$count(thresholdReward),
  );
}

export async function getThresholdReward(id: string): Promise<ThresholdRewardRow | null> {
  const [row] = await getDb().select().from(thresholdReward).where(eq(thresholdReward.id, id));
  return row ?? null;
}
