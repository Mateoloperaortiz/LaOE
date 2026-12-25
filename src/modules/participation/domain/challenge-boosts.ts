import { and, eq, gt, lte, type SQL } from "drizzle-orm";
import type { Executor } from "@/db/tx";
import type { CampaignPercent } from "../gamification-types";
import { boostCampaign, boosterItem } from "../schema";
import type { RewardBoosts } from "./rewards";

// Boosters y campañas que aplican a un reto: el booster lo elige el miembro sobre el reto o sobre
// la ocasión vinculada; la campaña la activa GH sobre cualquiera de los dos.

type BoostTarget = { challengeId: string } | { occasionId: string };

/** Booster propio, vigente y apuntado al objetivo. */
export async function findTargetedBooster(
  exec: Executor,
  personId: string,
  target: BoostTarget,
  now: Date,
): Promise<RewardBoosts["booster"]> {
  const [row] = await exec
    .select({ id: boosterItem.id, kind: boosterItem.kind })
    .from(boosterItem)
    .where(
      and(
        eq(boosterItem.personId, personId),
        eq(boosterItem.status, "AVAILABLE"),
        gt(boosterItem.expiresAt, now),
        "challengeId" in target
          ? eq(boosterItem.targetChallengeId, target.challengeId)
          : eq(boosterItem.targetOccasionId, target.occasionId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export function campaignIsLive(now: Date): SQL | undefined {
  const { status, startsAt, endsAt } = boostCampaign;
  return and(eq(status, "ACTIVE"), lte(startsAt, now), gt(endsAt, now));
}

/** Campaña vigente de mayor porcentaje sobre el objetivo. */
export async function activeCampaignFor(
  exec: Executor,
  target: BoostTarget,
  now: Date,
): Promise<RewardBoosts["campaign"]> {
  const rows = await exec
    .select({ id: boostCampaign.id, percent: boostCampaign.percent })
    .from(boostCampaign)
    .where(
      and(
        campaignIsLive(now),
        "challengeId" in target
          ? eq(boostCampaign.challengeId, target.challengeId)
          : eq(boostCampaign.occasionId, target.occasionId),
      ),
    );
  const [best] = rows.sort((a, b) => b.percent - a.percent);
  return best ? { ...best, percent: best.percent as CampaignPercent } : null;
}

/**
 * Solo lo apuntado al reto: un booster o campaña sobre la ocasión potencia el premio de la
 * asistencia, no el del reto. En serie: la conexión de una transacción es una sola.
 */
export async function challengeBoosts(
  exec: Executor,
  personId: string,
  challengeId: string,
  now: Date,
): Promise<RewardBoosts> {
  const target = { challengeId };
  return {
    booster: await findTargetedBooster(exec, personId, target, now),
    campaign: await activeCampaignFor(exec, target, now),
  };
}
