import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { challengeCompleted, challengeRejected } from "@/domain-events/participation";
import { t } from "@/shared/copy";
import type { ParticipationStatus } from "../gamification-types";
import { challenge, challengeParticipation, reward } from "../schema";
import {
  boostValues,
  type ExtraPercents,
  extraReason,
  grantReward,
  type ReserveRewardInput,
  type RewardBoosts,
  type RewardRow,
} from "./rewards";

// Participaciones en retos (ADR-067): la trivia se califica y premia en el momento; la evidencia
// queda pendiente con el premio reservado hasta la revisión de GH; el reto presencial sigue el
// ciclo del check-in de su ocasión. `requestId` absorbe los reintentos.

export type ChallengeRow = typeof challenge.$inferSelect;
export type ParticipationRow = typeof challengeParticipation.$inferSelect;

// FOR SHARE en el camino del miembro (ADR-035): las entregas no se serializan entre sí; una
// mutación admin (FOR UPDATE en challenges.ts) sí espera a las lecturas en curso.
export async function challengeForShare(
  ctx: CommandContext,
  id: string,
): Promise<ChallengeRow | null> {
  const [row] = await ctx.tx
    .select()
    .from(challenge)
    .where(eq(challenge.id, id))
    .for("share")
    .limit(1);
  return row ?? null;
}

export async function existingParticipation(
  ctx: CommandContext,
  challengeId: string,
  personId: string,
): Promise<ParticipationRow | null> {
  const [row] = await ctx.tx
    .select()
    .from(challengeParticipation)
    .where(
      and(
        eq(challengeParticipation.challengeId, challengeId),
        eq(challengeParticipation.personId, personId),
      ),
    )
    .for("update")
    .limit(1);
  return row ?? null;
}

export async function rewardOf(
  ctx: CommandContext,
  rewardId: string | null,
): Promise<RewardRow | null> {
  if (!rewardId) {
    return null;
  }
  const [row] = await ctx.tx.select().from(reward).where(eq(reward.id, rewardId)).limit(1);
  return row ?? null;
}

export function rewardReasons(
  row: ChallengeRow,
  percents: ExtraPercents,
): { base: string; extra: string } {
  return { base: t("T-2469", { reto: row.title }), extra: extraReason(percents, row.title) };
}

export function rewardInput(
  row: ChallengeRow,
  participation: ParticipationRow,
  boosts: RewardBoosts,
  now: Date,
): ReserveRewardInput {
  return {
    personId: participation.personId,
    termId: row.termId,
    source: "CHALLENGE",
    participationId: participation.id,
    base: row.basePoints,
    expectedTarget: { challengeId: row.id },
    ...boostValues(boosts),
    now,
  };
}

/** Entrega una reserva anterior: el motivo lleva los porcentajes guardados al reservar. */
export async function grantReserved(
  ctx: CommandContext,
  row: ChallengeRow,
  rewardId: string,
  now: Date,
): Promise<RewardRow> {
  const reserved = await rewardOf(ctx, rewardId);
  const reasons = rewardReasons(row, reserved ?? { personalPercent: 0, campaignPercent: 0 });
  return grantReward(ctx, rewardId, reasons, now);
}

export async function updateParticipation(
  ctx: CommandContext,
  id: string,
  values: Partial<typeof challengeParticipation.$inferInsert>,
  now: Date,
): Promise<ParticipationRow> {
  return writtenRow(
    ctx.tx
      .update(challengeParticipation)
      .set({ ...values, updatedAt: now })
      .where(eq(challengeParticipation.id, id))
      .returning(),
  );
}

/** Cierra la participación a nombre de quien ejecuta el comando. */
export function decideParticipation(
  ctx: CommandContext,
  id: string,
  values: {
    status: ParticipationStatus;
    reason?: string | null;
    checkInId?: string;
    rewardId?: string;
  },
  now: Date,
): Promise<ParticipationRow> {
  return updateParticipation(
    ctx,
    id,
    { ...values, decidedAt: now, decidedById: ctx.actor.personId },
    now,
  );
}

export async function emitCompleted(
  ctx: CommandContext,
  row: ChallengeRow,
  participation: ParticipationRow,
  granted: RewardRow,
): Promise<void> {
  await ctx.emit(
    eventOf(challengeCompleted, {
      participationId: participation.id,
      challengeId: row.id,
      challengeTitle: row.title,
      kind: row.kind,
      personId: participation.personId,
      termId: row.termId,
      base: granted.baseGranted,
      extra: granted.extraPoints,
      points: granted.baseGranted + granted.extraPoints,
    }),
  );
}

export async function emitRejected(
  ctx: CommandContext,
  row: ChallengeRow,
  participation: ParticipationRow,
  reason: string,
): Promise<void> {
  await ctx.emit(
    eventOf(challengeRejected, {
      participationId: participation.id,
      challengeId: row.id,
      challengeTitle: row.title,
      personId: participation.personId,
      termId: row.termId,
      reason,
    }),
  );
}

/** Todas las participaciones de una persona (para Mis datos, G-T6). */
export async function listParticipationsForPerson(personId: string): Promise<ParticipationRow[]> {
  return getDb()
    .select()
    .from(challengeParticipation)
    .where(eq(challengeParticipation.personId, personId))
    .orderBy(asc(challengeParticipation.submittedAt));
}
