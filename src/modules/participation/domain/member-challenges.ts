import { and, asc, eq, gt, inArray, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import type {
  BoosterKind,
  CampaignPercent,
  ChallengeAudience,
  ChallengeKind,
  ChallengeState,
  MemberChallengeStatus,
  ParticipationStatus,
  RewardBreakdown,
  RewardStatus,
} from "../gamification-types";
import {
  boostCampaign,
  boosterItem,
  challenge,
  challengeEvidenceFile,
  challengeParticipation,
  occasion,
  reward,
} from "../schema";
import { campaignIsLive } from "./challenge-boosts";
import { questionsOf } from "./challenges";
import { audienceIncludes, challengeState, memberChallengeStatus } from "./gamification-pure";
import { resolveMemberContext } from "./member-context";
import { extraPercent, type RewardRow } from "./rewards";

// Lecturas del miembro: proyecciones explícitas; correctIndex solo cuando el reto cerró.

export interface MemberChallengeCard {
  id: string;
  kind: ChallengeKind;
  title: string;
  state: ChallengeState;
  opensAt: Date;
  closesAt: Date;
  basePoints: number;
  audience: ChallengeAudience;
  status: MemberChallengeStatus;
  occasion: { title: string; publicId: string; startsAt: Date } | null;
  campaignPercent: 0 | CampaignPercent;
  /** Fin de la campaña vigente, para el aviso "+n % hasta {fecha}". */
  campaignEndsAt: Date | null;
  /** El booster elegido por el miembro para este reto. */
  boosterKind: BoosterKind | null;
  /** base + extra entregados, solo cuando la participación está COMPLETED. */
  rewardPoints: number | null;
  /** base + extra reservados, solo cuando la participación está PENDING. */
  pendingPoints: number | null;
}

export interface MemberChallengeDetail extends MemberChallengeCard {
  description: string;
  passPercent: number | null;
  questions: Array<{
    ordinal: number;
    prompt: string;
    options: string[];
    correctIndex: number | null;
  }>;
  participation: {
    status: ParticipationStatus;
    submittedAt: Date;
    answers: number[] | null;
    score: number | null;
    total: number | null;
    evidenceText: string | null;
    files: Array<{ id: string; status: string }>;
    reason: string | null;
    reward: {
      base: number;
      extra: number;
      capped: boolean;
      personalConsumed: boolean;
      /** El miembro pidió booster pero la campaña lo cubrió: quedó disponible (T-2437). */
      boosterRequested: boolean;
      status: RewardStatus;
    } | null;
  } | null;
}

// El join de la participación filtra por la persona: una fila por reto, con su entrega si existe.
function memberSelect(exec: Executor, personId: string) {
  return exec
    .select({
      row: challenge,
      participation: challengeParticipation,
      reward,
      occasionTitle: occasion.title,
      occasionPublicId: occasion.publicId,
      occasionStartsAt: occasion.startsAt,
    })
    .from(challenge)
    .leftJoin(
      challengeParticipation,
      and(
        eq(challengeParticipation.challengeId, challenge.id),
        eq(challengeParticipation.personId, personId),
      ),
    )
    .leftJoin(reward, eq(reward.id, challengeParticipation.rewardId))
    .leftJoin(occasion, eq(occasion.id, challenge.occasionId));
}

type MemberReadRow = Awaited<ReturnType<typeof memberSelect>>[number];

/** El premio guardado en su forma de entrega, para el replay idempotente y el detalle del reto. */
export function breakdownOf(row: RewardRow): RewardBreakdown {
  const extraRequested = Math.floor((row.basePoints * extraPercent(row)) / 100);
  return {
    base: row.basePoints,
    personalPercent: row.personalPercent as RewardBreakdown["personalPercent"],
    campaignPercent: row.campaignPercent as RewardBreakdown["campaignPercent"],
    extraRequested,
    baseGranted: row.baseGranted,
    extraGranted: row.extraPoints,
    personalConsumed: row.boosterItemId !== null,
    capped: row.baseGranted < row.basePoints || row.extraPoints < extraRequested,
  };
}

interface ActiveCampaign {
  percent: CampaignPercent;
  endsAt: Date;
}

function toCard(
  item: MemberReadRow,
  state: ChallengeState,
  campaigns: Map<string, ActiveCampaign>,
  boosterKinds: Map<string, BoosterKind>,
): MemberChallengeCard {
  const { participation, reward: rewardRow } = item;
  const points = rewardRow ? rewardRow.baseGranted + rewardRow.extraPoints : null;
  const campaign = campaigns.get(item.row.id);
  return {
    id: item.row.id,
    kind: item.row.kind,
    title: item.row.title,
    state,
    opensAt: item.row.opensAt,
    closesAt: item.row.closesAt,
    basePoints: item.row.basePoints,
    audience: item.row.audience,
    status: memberChallengeStatus(state, participation),
    occasion:
      item.occasionTitle && item.occasionPublicId && item.occasionStartsAt
        ? {
            title: item.occasionTitle,
            publicId: item.occasionPublicId,
            startsAt: item.occasionStartsAt,
          }
        : null,
    campaignPercent: campaign?.percent ?? 0,
    campaignEndsAt: campaign?.endsAt ?? null,
    boosterKind: boosterKinds.get(item.row.id) ?? null,
    rewardPoints: participation?.status === "COMPLETED" ? points : null,
    pendingPoints: participation?.status === "PENDING" ? points : null,
  };
}

/** La campaña vigente de mayor porcentaje de cada reto, propia o de su ocasión vinculada. */
async function activeCampaignsByChallenge(
  rows: MemberReadRow[],
  now: Date,
  exec: Executor,
): Promise<Map<string, ActiveCampaign>> {
  const challengeIds = rows.map((item) => item.row.id);
  const occasionOf = new Map(
    rows.flatMap(({ row }) => (row.occasionId ? [[row.occasionId, row.id]] : [])),
  );
  const occasionIds = rows.flatMap(({ row }) => row.occasionId ?? []);
  if (challengeIds.length === 0) {
    return new Map();
  }
  const campaigns = await exec
    .select({
      percent: boostCampaign.percent,
      endsAt: boostCampaign.endsAt,
      challengeId: boostCampaign.challengeId,
      occasionId: boostCampaign.occasionId,
    })
    .from(boostCampaign)
    .where(
      and(
        campaignIsLive(now),
        occasionIds.length > 0
          ? or(
              inArray(boostCampaign.challengeId, challengeIds),
              inArray(boostCampaign.occasionId, occasionIds),
            )
          : inArray(boostCampaign.challengeId, challengeIds),
      ),
    );
  const byChallenge = new Map<string, ActiveCampaign>();
  for (const campaign of campaigns) {
    const targets = [
      campaign.challengeId,
      campaign.occasionId ? occasionOf.get(campaign.occasionId) : undefined,
    ];
    for (const targetId of targets) {
      if (!targetId) continue;
      const current = byChallenge.get(targetId);
      if (!current || campaign.percent > current.percent) {
        byChallenge.set(targetId, {
          percent: campaign.percent as CampaignPercent,
          endsAt: campaign.endsAt,
        });
      }
    }
  }
  return byChallenge;
}

/** Boosters vigentes del miembro apuntados a los retos dados. */
async function boosterKindsFor(
  personId: string,
  challengeIds: string[],
  now: Date,
  exec: Executor,
): Promise<Map<string, BoosterKind>> {
  if (challengeIds.length === 0) {
    return new Map();
  }
  const rows = await exec
    .select({ kind: boosterItem.kind, targetChallengeId: boosterItem.targetChallengeId })
    .from(boosterItem)
    .where(
      and(
        eq(boosterItem.personId, personId),
        eq(boosterItem.status, "AVAILABLE"),
        gt(boosterItem.expiresAt, now),
        inArray(boosterItem.targetChallengeId, challengeIds),
      ),
    );
  return new Map(
    rows.flatMap((row) => (row.targetChallengeId ? [[row.targetChallengeId, row.kind]] : [])),
  );
}

const CLOSED_VISIBLE_MS = 30 * 86_400_000;

/**
 * Los retos publicados del término que son del público de la persona. Los cerrados se conservan solo
 * si participó o cerraron hace menos de 30 días. El público se resuelve acá, con el término de los
 * retos (ADR-122).
 */
export async function listChallengesForMember(
  personId: string,
  termId: string,
  now = new Date(),
): Promise<MemberChallengeCard[]> {
  const db = getDb();
  const member = await resolveMemberContext(personId, termId, db);
  if (!member) {
    return [];
  }
  const rows = await memberSelect(db, personId).where(
    and(eq(challenge.termId, termId), eq(challenge.status, "PUBLISHED")),
  );
  const visible = rows.filter(
    ({ row, participation }) =>
      audienceIncludes(row, member) &&
      (participation !== null || now.getTime() - row.closesAt.getTime() <= CLOSED_VISIBLE_MS),
  );
  const [campaigns, boosters] = await Promise.all([
    activeCampaignsByChallenge(visible, now, db),
    boosterKindsFor(
      personId,
      visible.map((item) => item.row.id),
      now,
      db,
    ),
  ]);
  return visible
    .map((item) => toCard(item, challengeState(item.row, now), campaigns, boosters))
    .sort((a, b) => a.closesAt.getTime() - b.closesAt.getTime());
}

/**
 * El detalle de un reto publicado, o null si no existe o la persona no es de su público, que se
 * resuelve con el término del reto y no con el vigente.
 */
export async function getChallengeForMember(
  id: string,
  personId: string,
  now = new Date(),
): Promise<MemberChallengeDetail | null> {
  const db = getDb();
  const [item] = await memberSelect(db, personId).where(
    and(eq(challenge.id, id), eq(challenge.status, "PUBLISHED")),
  );
  if (!item) {
    return null;
  }
  const member = await resolveMemberContext(personId, item.row.termId, db);
  if (!audienceIncludes(item.row, member)) {
    return null;
  }
  const state = challengeState(item.row, now);
  const questions = await questionsOf(db, id);
  const { participation, reward: rewardRow } = item;
  const files = participation
    ? await db
        .select({ id: challengeEvidenceFile.id, status: challengeEvidenceFile.status })
        .from(challengeEvidenceFile)
        .where(eq(challengeEvidenceFile.participationId, participation.id))
        .orderBy(asc(challengeEvidenceFile.ordinal))
    : [];
  const [campaigns, boosters] = await Promise.all([
    activeCampaignsByChallenge([item], now, db),
    boosterKindsFor(personId, [id], now, db),
  ]);
  return {
    ...toCard(item, state, campaigns, boosters),
    description: item.row.description,
    passPercent: item.row.passPercent,
    questions: questions.map((question) => ({
      ordinal: question.ordinal,
      prompt: question.prompt,
      options: question.options,
      correctIndex: state === "CLOSED" ? question.correctIndex : null,
    })),
    participation: participation
      ? {
          status: participation.status,
          submittedAt: participation.submittedAt,
          answers: participation.answers,
          score: participation.score,
          total: questions.length > 0 ? questions.length : null,
          evidenceText: participation.evidenceText,
          files,
          reason: participation.reason,
          reward: rewardRow
            ? {
                base: rewardRow.baseGranted,
                extra: rewardRow.extraPoints,
                capped: breakdownOf(rewardRow).capped,
                personalConsumed: rewardRow.boosterItemId !== null,
                boosterRequested:
                  rewardRow.requestedPersonalPercent > 0 && rewardRow.boosterItemId === null,
                status: rewardRow.status,
              }
            : null,
        }
      : null,
  };
}

/** El reto abierto sin participación con la fecha límite más próxima (para Mi OE). */
export async function nextChallengeForMember(
  personId: string,
  termId: string,
  now = new Date(),
): Promise<MemberChallengeCard | null> {
  const cards = await listChallengesForMember(personId, termId, now);
  return cards.find((card) => card.state === "OPEN" && card.status === "AVAILABLE") ?? null;
}
