import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireRow, writtenRow } from "@/db/rows";
import type { CommandContext, Executor } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { challengeRewardReversed } from "@/domain-events/participation";
import { lockOpenTermPoints } from "@/modules/terms";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type {
  BoosterKind,
  CampaignPercent,
  PersonalPercent,
  RewardBreakdown,
  RewardCaps,
  RewardSource,
} from "../gamification-types";
import { boosterItem, challenge, challengeParticipation, reward, rewardStatus } from "../schema";
import { lockPersonRewards } from "./batch-lock";
import { boosterPercent, computeReward, dayKeyFor, weekKeyFor } from "./gamification-pure";
import { creditReward, reverseRewardCredits } from "./ledger";

// Premios de la gamificación (ADR-067): reservar calcula contra el cupo sin tocar el libro,
// confirmar escribe las entradas CHALLENGE/BOOST, liberar devuelve el booster y revertir anula los
// créditos con REVERSAL sin reabrir cupo.

export type RewardRow = typeof reward.$inferSelect;

/** El error de un paso que ya no aplica nombra el estado del premio (ADR-123). */
function staleReward(status: RewardRow["status"]): DomainError {
  const label = tLabels("T-3267", rewardStatus.enumValues)[status] ?? status;
  return new DomainError(t("T-676", { estado: label.toLowerCase() }));
}

export interface ReserveRewardInput {
  personId: string;
  termId: string;
  source: RewardSource;
  participationId?: string | null;
  checkInId?: string | null;
  /** Base del reto (0 a 20) o puntos de la ocasión para CHECKIN (ADR-087). */
  base: number;
  /** Booster propio validado por el llamador; el lock revalida estado, vigencia y objetivo. */
  boosterItemId?: string | null;
  /** Objetivo que el llamador espera del booster: si se re-apuntó a otra cosa, no se consume. */
  expectedTarget?: { challengeId?: string | null; occasionId?: string | null } | undefined;
  /** 0 si no hay booster personal. */
  personalPercent: PersonalPercent;
  campaignId?: string | null;
  campaignPercent: 0 | CampaignPercent;
  now?: Date | undefined;
}

/** El booster propio y la campaña que apuntan a lo que se premia. */
export interface RewardBoosts {
  booster: { id: string; kind: BoosterKind } | null;
  campaign: { id: string; percent: CampaignPercent } | null;
}

/** Los dos aportes como los pide la reserva. */
export function boostValues({ booster, campaign }: RewardBoosts) {
  return {
    boosterItemId: booster?.id ?? null,
    personalPercent: booster ? boosterPercent(booster.kind) : 0,
    campaignId: campaign?.id ?? null,
    campaignPercent: campaign?.percent ?? 0,
  } as const;
}

export interface ExtraPercents {
  personalPercent: number;
  campaignPercent: number;
}

/** El booster y la campaña se suman hasta el doble de la base. */
export function extraPercent({ personalPercent, campaignPercent }: ExtraPercents): number {
  return Math.min(personalPercent + campaignPercent, 100);
}

/** El motivo del extra en el libro: su porcentaje y el título del reto o de la ocasión. */
export function extraReason(percents: ExtraPercents, title: string): string {
  return t("T-2470", { porcentaje: extraPercent(percents), origen: title });
}

/** Puntos extra ya comprometidos en el día y la semana de la reserva: RESERVED + GRANTED + REVERSED. */
async function usedRewardPoints(
  exec: Executor,
  personId: string,
  dayKey: string,
  weekKey: string,
): Promise<{ daily: number; weekly: number }> {
  const [row] = await exec
    .select({
      daily: sql<number>`coalesce(sum(case when ${reward.dayKey} = ${dayKey} then ${reward.baseGranted} + ${reward.extraPoints} else 0 end), 0)::int`,
      weekly: sql<number>`coalesce(sum(case when ${reward.weekKey} = ${weekKey} then ${reward.baseGranted} + ${reward.extraPoints} else 0 end), 0)::int`,
    })
    .from(reward)
    .where(
      and(
        eq(reward.personId, personId),
        inArray(reward.status, ["RESERVED", "GRANTED", "REVERSED"]),
      ),
    );
  return { daily: row?.daily ?? 0, weekly: row?.weekly ?? 0 };
}

/**
 * Calcula el premio contra el cupo del día y de la semana de Colombia. El booster se toma solo si
 * aporta por encima de la campaña; si se fue con otra operación, se recalcula sin la parte personal.
 */
async function priceReward(
  ctx: CommandContext,
  input: ReserveRewardInput,
  caps: RewardCaps,
  now: Date,
) {
  const dayKey = dayKeyFor(now);
  const weekKey = weekKeyFor(now);
  const used = await usedRewardPoints(ctx.tx, input.personId, dayKey, weekKey);
  const compute = (personalPercent: PersonalPercent) =>
    computeReward({
      base: input.base,
      personalPercent,
      campaignPercent: input.campaignPercent,
      usedDaily: used.daily,
      usedWeekly: used.weekly,
      caps,
      // La asistencia (CHECKIN) ya acredita su base fuera del cupo: aquí solo pesa el extra.
      baseCountsTowardCap: input.source === "CHALLENGE",
    });
  const requested = compute(input.personalPercent);
  const booster =
    requested.personalConsumed && input.boosterItemId
      ? await lockConsumableBooster(ctx, input.boosterItemId, input.expectedTarget, now)
      : null;
  const breakdown = requested.personalConsumed && !booster ? compute(0) : requested;
  return {
    breakdown,
    values: {
      basePoints: input.base,
      personalPercent: breakdown.personalConsumed ? input.personalPercent : 0,
      requestedPersonalPercent: input.personalPercent,
      campaignPercent: input.campaignPercent,
      campaignId: input.campaignId ?? null,
      boosterItemId: booster?.id ?? null,
      baseGranted: breakdown.baseGranted,
      extraPoints: breakdown.extraGranted,
      dayKey,
      weekKey,
      capDaily: caps.daily,
      capWeekly: caps.weekly,
      reservedAt: now,
    },
  };
}

async function markBoosterReserved(ctx: CommandContext, boosterId: string | null): Promise<void> {
  if (!boosterId) return;
  await ctx.tx
    .update(boosterItem)
    .set({ status: "RESERVED" })
    .where(and(eq(boosterItem.id, boosterId), eq(boosterItem.status, "AVAILABLE")));
}

/** Reserva el premio de una entrega o de un check-in impulsado, sin escribir en el libro. */
export async function reserveReward(
  ctx: CommandContext,
  input: ReserveRewardInput,
  caps: RewardCaps,
): Promise<{ reward: RewardRow; breakdown: RewardBreakdown }> {
  await lockOpenTermPoints(ctx.tx, input.termId);
  await lockPersonRewards(ctx.tx, input.personId);
  const { breakdown, values } = await priceReward(ctx, input, caps, input.now ?? new Date());
  const row = await writtenRow(
    ctx.tx
      .insert(reward)
      .values({
        ...values,
        personId: input.personId,
        termId: input.termId,
        source: input.source,
        participationId: input.participationId ?? null,
        checkInId: input.checkInId ?? null,
      })
      .returning(),
  );
  await markBoosterReserved(ctx, values.boosterItemId);
  await ctx.audit({
    action: "reward.reserved",
    entityType: "reward",
    entityId: row.id,
    after: { personId: input.personId, termId: input.termId, source: input.source, breakdown },
  });
  return { reward: row, breakdown };
}

/**
 * Vuelve a reservar un premio liberado, con el cupo y el booster de hoy: la reaprobación de un
 * check-in no puede insertar otra fila por el unique de `checkInId`.
 */
export async function rereserveReward(
  ctx: CommandContext,
  rewardId: string,
  input: ReserveRewardInput,
  caps: RewardCaps,
  now = new Date(),
): Promise<void> {
  await lockOpenTermPoints(ctx.tx, input.termId);
  await lockPersonRewards(ctx.tx, input.personId);
  const previous = await rewardForUpdate(ctx, rewardId);
  if (
    previous.status !== "RELEASED" ||
    previous.personId !== input.personId ||
    previous.termId !== input.termId
  ) {
    throw staleReward(previous.status);
  }
  const { values } = await priceReward(ctx, input, caps, now);
  await markBoosterReserved(ctx, values.boosterItemId);
  await ctx.tx
    .update(reward)
    .set({ ...values, status: "RESERVED", decidedAt: null, decidedById: null, reason: null })
    .where(eq(reward.id, rewardId));
}

/**
 * Bloquea el booster si sigue disponible, vigente y apuntado donde el llamador espera. Si no,
 * devuelve null y el premio continúa sin la parte personal (nunca aborta la acción).
 */
async function lockConsumableBooster(
  ctx: CommandContext,
  boosterId: string,
  expected: ReserveRewardInput["expectedTarget"],
  now: Date,
): Promise<typeof boosterItem.$inferSelect | null> {
  const [row] = await ctx.tx
    .select()
    .from(boosterItem)
    .where(eq(boosterItem.id, boosterId))
    .for("update");
  if (!row || row.status !== "AVAILABLE" || row.expiresAt <= now) {
    return null;
  }
  const matches =
    !expected ||
    (expected.challengeId != null && row.targetChallengeId === expected.challengeId) ||
    (expected.occasionId != null && row.targetOccasionId === expected.occasionId);
  return matches ? row : null;
}

async function rewardForUpdate(ctx: CommandContext, rewardId: string): Promise<RewardRow> {
  return requireRow(
    ctx.tx.select().from(reward).where(eq(reward.id, rewardId)).for("update").limit(1),
  );
}

/**
 * Confirma una reserva: acredita la base (CHALLENGE) y el extra (BOOST) en el ledger, consume el
 * booster y estampa la decisión. Idempotente: un premio ya GRANTED se devuelve tal cual.
 */
export async function grantReward(
  ctx: CommandContext,
  rewardId: string,
  reasons: { base: string; extra: string },
  now = new Date(),
): Promise<RewardRow> {
  const row = await rewardForUpdate(ctx, rewardId);
  if (row.status === "GRANTED") {
    return row;
  }
  if (row.status !== "RESERVED") {
    throw staleReward(row.status);
  }
  await lockOpenTermPoints(ctx.tx, row.termId);
  // La base del CHECKIN ya está en el ledger como entrada CHECKIN (creditCheckIn): el premio
  // solo materializa el extra BOOST; la entrada CHALLENGE es exclusiva de los retos.
  if (row.source === "CHALLENGE") {
    await creditReward(ctx, {
      rewardId: row.id,
      personId: row.personId,
      termId: row.termId,
      kind: "CHALLENGE",
      points: row.baseGranted,
      reason: reasons.base,
    });
  }
  await creditReward(ctx, {
    rewardId: row.id,
    personId: row.personId,
    termId: row.termId,
    kind: "BOOST",
    points: row.extraPoints,
    reason: reasons.extra,
  });
  if (row.boosterItemId) {
    await ctx.tx
      .update(boosterItem)
      .set({ status: "CONSUMED", consumedRewardId: row.id })
      .where(and(eq(boosterItem.id, row.boosterItemId), eq(boosterItem.status, "RESERVED")));
  }
  await ctx.tx
    .update(reward)
    .set({ status: "GRANTED", decidedAt: now, decidedById: ctx.actor.personId })
    .where(eq(reward.id, row.id));
  await ctx.audit({
    action: "reward.granted",
    entityType: "reward",
    entityId: row.id,
    before: { status: "RESERVED" },
    after: { status: "GRANTED", baseGranted: row.baseGranted, extraPoints: row.extraPoints },
  });
  return { ...row, status: "GRANTED", decidedAt: now, decidedById: ctx.actor.personId };
}

/** Reserva y confirma seguidas: el premio inmediato de la trivia y del reto presencial. */
export async function reserveAndGrantReward(
  ctx: CommandContext,
  input: ReserveRewardInput,
  caps: RewardCaps,
  reasons: { base: string; extra: string },
): Promise<{ reward: RewardRow; breakdown: RewardBreakdown }> {
  const reserved = await reserveReward(ctx, input, caps);
  const granted = await grantReward(ctx, reserved.reward.id, reasons, input.now ?? new Date());
  return { reward: granted, breakdown: reserved.breakdown };
}

/** Libera una reserva sin entregar (rechazo o cancelación): el booster vuelve a AVAILABLE. */
export async function releaseReward(
  ctx: CommandContext,
  rewardId: string,
  reason: string,
): Promise<RewardRow> {
  const row = await rewardForUpdate(ctx, rewardId);
  if (row.status === "RELEASED") {
    return row;
  }
  if (row.status !== "RESERVED") {
    throw staleReward(row.status);
  }
  const now = new Date();
  if (row.boosterItemId) {
    await ctx.tx
      .update(boosterItem)
      .set({ status: "AVAILABLE", targetChallengeId: null, targetOccasionId: null })
      .where(and(eq(boosterItem.id, row.boosterItemId), eq(boosterItem.status, "RESERVED")));
  }
  await ctx.tx
    .update(reward)
    .set({ status: "RELEASED", decidedAt: now, decidedById: ctx.actor.personId, reason })
    .where(eq(reward.id, row.id));
  await ctx.audit({
    action: "reward.released",
    entityType: "reward",
    entityId: row.id,
    before: { status: "RESERVED" },
    after: { status: "RELEASED", reason },
  });
  return { ...row, status: "RELEASED", decidedAt: now, decidedById: ctx.actor.personId, reason };
}

/**
 * Revierte un premio entregado (anulación de GH con motivo y step-up, o la anulación del check-in
 * impulsado): escribe la REVERSAL de cada entrada viva y devuelve el booster consumido si sigue
 * vigente. Una reversión no reabre el cupo: REVERSED sigue contando en el día y la semana.
 */
export async function reverseReward(
  ctx: CommandContext,
  rewardId: string,
  reason: string,
  now = new Date(),
): Promise<{ reversed: number }> {
  const row = await rewardForUpdate(ctx, rewardId);
  if (row.status === "REVERSED") {
    return { reversed: 0 };
  }
  if (row.status !== "GRANTED") {
    throw staleReward(row.status);
  }
  await lockOpenTermPoints(ctx.tx, row.termId);
  const reversed = await reverseRewardCredits(ctx, rewardId, reason);
  let boosterReturned = false;
  if (row.boosterItemId) {
    const [booster] = await ctx.tx
      .select()
      .from(boosterItem)
      .where(eq(boosterItem.id, row.boosterItemId))
      .for("update");
    if (booster?.status === "CONSUMED" && booster.expiresAt > now) {
      await ctx.tx
        .update(boosterItem)
        .set({
          status: "AVAILABLE",
          targetChallengeId: null,
          targetOccasionId: null,
          consumedRewardId: null,
        })
        .where(eq(boosterItem.id, booster.id));
      boosterReturned = true;
    }
  }
  await ctx.tx
    .update(reward)
    .set({ status: "REVERSED", decidedAt: now, decidedById: ctx.actor.personId, reason })
    .where(eq(reward.id, row.id));
  await ctx.audit({
    action: "reward.reversed",
    entityType: "reward",
    entityId: row.id,
    before: { status: "GRANTED", baseGranted: row.baseGranted, extraPoints: row.extraPoints },
    after: { status: "REVERSED", reason, reversed, boosterReturned },
  });
  await ctx.emit(
    eventOf(challengeRewardReversed, {
      personId: row.personId,
      termId: row.termId,
      rewardId: row.id,
      participationId: row.participationId,
      checkInId: row.checkInId,
    }),
  );
  return { reversed };
}

/** Entregas de los retos del término en un estado. */
export async function countTermParticipations(
  exec: Executor,
  termId: string,
  status: "PENDING" | "COMPLETED",
): Promise<number> {
  const termChallenges = exec
    .select({ id: challenge.id })
    .from(challenge)
    .where(eq(challenge.termId, termId));
  return exec.$count(
    challengeParticipation,
    and(
      inArray(challengeParticipation.challengeId, termChallenges),
      eq(challengeParticipation.status, status),
    ),
  );
}

/** Lo que bloquea el cierre de puntos del término: entregas y reservas vivas. */
export async function countPendingGamification(
  termId: string,
  exec: Executor,
): Promise<{ pendingParticipations: number; reservedRewards: number }> {
  const pendingParticipations = await countTermParticipations(exec, termId, "PENDING");
  const reserved = await exec.$count(
    reward,
    and(eq(reward.termId, termId), eq(reward.status, "RESERVED")),
  );
  return { pendingParticipations, reservedRewards: reserved };
}

/** Premios de la persona para "Mis datos" (ADR-034), del más reciente al más viejo. */
export async function listRewardsForPerson(personId: string): Promise<
  Array<{
    source: RewardRow["source"];
    status: RewardRow["status"];
    basePoints: number;
    extraPoints: number;
    dayKey: string;
    weekKey: string;
    reservedAt: Date;
    decidedAt: Date | null;
  }>
> {
  return getDb()
    .select({
      source: reward.source,
      status: reward.status,
      basePoints: reward.basePoints,
      extraPoints: reward.extraPoints,
      dayKey: reward.dayKey,
      weekKey: reward.weekKey,
      reservedAt: reward.reservedAt,
      decidedAt: reward.decidedAt,
    })
    .from(reward)
    .where(eq(reward.personId, personId))
    .orderBy(desc(reward.reservedAt));
}
