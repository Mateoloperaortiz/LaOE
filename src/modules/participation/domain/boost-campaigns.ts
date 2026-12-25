import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { CAMPAIGN_PERCENTS, type CampaignPercent } from "../gamification-types";
import { boostCampaign, challenge, occasion } from "../schema";
import { type BoosterTargetView, challengeTarget, occasionTarget } from "./boosters";
import { campaignIsLive } from "./challenge-boosts";

type BoostCampaignRow = typeof boostCampaign.$inferSelect;

// Campañas de puntos: una fila por objetivo; vigencia por ventana en UTC.

export const boostCampaignInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  percent: z.coerce.number().pipe(z.literal(CAMPAIGN_PERCENTS)),
  challengeIds: z
    .array(z.string().trim().min(1).max(80))
    .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
    .default([]),
  occasionIds: z
    .array(z.string().trim().min(1).max(80))
    .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
    .default([]),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
});

export type BoostCampaignInput = z.infer<typeof boostCampaignInputSchema>;

export async function createBoostCampaigns(
  ctx: CommandContext,
  input: BoostCampaignInput,
  context: { termId: string },
): Promise<{ ids: string[] }> {
  const errors = tList("T-2539");
  const challengeIds = uniqueIds(input.challengeIds);
  const occasionIds = uniqueIds(input.occasionIds);
  if (challengeIds.length + occasionIds.length === 0) {
    throw new DomainError(errors[0], "challengeIds");
  }
  if (!(input.startsAt < input.endsAt)) {
    throw new DomainError(errors[1], "endsAt");
  }
  const challenges = challengeIds.length
    ? await ctx.tx
        .select({ id: challenge.id, termId: challenge.termId, status: challenge.status })
        .from(challenge)
        .where(inArray(challenge.id, challengeIds))
    : [];
  const occasions = occasionIds.length
    ? await ctx.tx
        .select({ id: occasion.id, termId: occasion.termId, status: occasion.status })
        .from(occasion)
        .where(inArray(occasion.id, occasionIds))
    : [];
  const found = [...challenges, ...occasions];
  if (
    found.length !== challengeIds.length + occasionIds.length ||
    found.some((row) => row.termId !== context.termId || row.status === "CANCELLED")
  ) {
    throw new DomainError(errors[2]);
  }
  const targets = [
    ...challengeIds.map((challengeId) => ({ challengeId })),
    ...occasionIds.map((occasionId) => ({ occasionId })),
  ];
  const ids: string[] = [];
  for (const target of targets) {
    const row = await writtenRow(
      ctx.tx
        .insert(boostCampaign)
        .values({
          termId: context.termId,
          name: input.name,
          percent: input.percent,
          ...target,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          createdById: ctx.actor.personId,
        })
        .returning({ id: boostCampaign.id }),
    );
    ids.push(row.id);
    await ctx.audit({
      action: "campaign.created",
      entityType: "boost_campaign",
      entityId: row.id,
      after: { ...input, target },
    });
  }
  return { ids };
}

export async function cancelBoostCampaign(ctx: CommandContext, id: string): Promise<void> {
  const row = await requireRow(
    ctx.tx.select().from(boostCampaign).where(eq(boostCampaign.id, id)).for("update"),
  );
  if (row.status === "CANCELLED") {
    return;
  }
  await ctx.tx
    .update(boostCampaign)
    .set({ status: "CANCELLED", cancelledAt: new Date() })
    .where(eq(boostCampaign.id, row.id));
  await ctx.audit({
    action: "campaign.cancelled",
    entityType: "boost_campaign",
    entityId: row.id,
    before: { status: row.status },
    after: { status: "CANCELLED" },
  });
}

type CampaignAdminState = "SCHEDULED" | "ACTIVE" | "ENDED" | "CANCELLED";

function campaignState(campaign: BoostCampaignRow, now: Date): CampaignAdminState {
  if (campaign.status === "CANCELLED") return "CANCELLED";
  if (campaign.startsAt > now) return "SCHEDULED";
  return campaign.endsAt > now ? "ACTIVE" : "ENDED";
}

interface CampaignAdminRow extends BoostCampaignRow {
  targetTitle: string;
  state: CampaignAdminState;
}

/** Campañas del término para el panel, con el estado derivado de la ventana. */
export async function listBoostCampaignsAdmin(
  termId: string,
  now = new Date(),
): Promise<CampaignAdminRow[]> {
  const rows = await getDb()
    .select({
      campaign: boostCampaign,
      challengeTitle: challenge.title,
      occasionTitle: occasion.title,
    })
    .from(boostCampaign)
    .leftJoin(challenge, eq(challenge.id, boostCampaign.challengeId))
    .leftJoin(occasion, eq(occasion.id, boostCampaign.occasionId))
    .where(eq(boostCampaign.termId, termId))
    .orderBy(desc(boostCampaign.createdAt));
  return rows.map(({ campaign, challengeTitle, occasionTitle }) => ({
    ...campaign,
    targetTitle: challengeTitle ?? occasionTitle ?? "—",
    state: campaignState(campaign, now),
  }));
}

interface MemberCampaignView {
  id: string;
  percent: CampaignPercent;
  endsAt: Date;
  target: BoosterTargetView;
}

/** Campañas vigentes del término para el miembro, con el objetivo enlazado. */
export async function listActiveBoostCampaignsForMember(
  termId: string,
  now = new Date(),
): Promise<MemberCampaignView[]> {
  const rows = await getDb()
    .select({
      id: boostCampaign.id,
      percent: boostCampaign.percent,
      endsAt: boostCampaign.endsAt,
      challengeId: boostCampaign.challengeId,
      occasionId: boostCampaign.occasionId,
      challengeTitle: challenge.title,
      occasionTitle: occasion.title,
      occasionPublicId: occasion.publicId,
    })
    .from(boostCampaign)
    .leftJoin(challenge, eq(challenge.id, boostCampaign.challengeId))
    .leftJoin(occasion, eq(occasion.id, boostCampaign.occasionId))
    .where(and(eq(boostCampaign.termId, termId), campaignIsLive(now)))
    .orderBy(boostCampaign.endsAt);
  return rows.flatMap((row): MemberCampaignView[] => {
    let target: BoosterTargetView;
    if (row.challengeId && row.challengeTitle) {
      target = challengeTarget({ id: row.challengeId, title: row.challengeTitle });
    } else if (row.occasionId && row.occasionTitle && row.occasionPublicId) {
      target = occasionTarget({
        id: row.occasionId,
        title: row.occasionTitle,
        publicId: row.occasionPublicId,
      });
    } else {
      return [];
    }
    return [{ id: row.id, percent: row.percent, endsAt: row.endsAt, target }];
  });
}
