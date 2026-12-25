import { and, eq } from "drizzle-orm";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import type { ParticipationStatus } from "../gamification-types";
import { challenge, challengeParticipation, type checkIn } from "../schema";
import { challengeBoosts } from "./challenge-boosts";
import {
  decideParticipation,
  emitCompleted,
  emitRejected,
  existingParticipation,
  grantReserved,
  rewardInput,
  rewardReasons,
  updateParticipation,
} from "./challenge-participation";
import type { ChallengeRow, ParticipationRow } from "./challenges";
import { audienceIncludes, challengeState } from "./gamification-pure";
import { type GamificationSettings, resolveMemberContext } from "./member-context";
import type { OccasionRow } from "./occasion-reads";
import {
  grantReward,
  type RewardRow,
  releaseReward,
  rereserveReward,
  reserveAndGrantReward,
  reserveReward,
  reverseReward,
} from "./rewards";

// El tipo sale del esquema y no de check-ins.ts: ese módulo llega a este por check-in-transition.ts.
type CheckInRow = typeof checkIn.$inferSelect;

interface PresentialInput {
  checkIn: CheckInRow;
  occasion: OccasionRow;
  outcome: "APPROVED" | "PENDING" | "REJECTED" | "CANCELLED";
  reason?: string | null;
  /**
   * Motivo con el que se cierra la entrega pendiente en un rechazo. Sin él vale el automático de
   * una asistencia no aprobada (T-2579); la excusa trae el suyo (T-3205, ADR-111).
   */
  rejectionReason?: string | undefined;
  now?: Date | undefined;
}

/**
 * Gancho del check-in: el reto presencial de la ocasión completa, reserva o anula la participación
 * según el desenlace del registro. Lo ya reservado o completado se decide aunque hayan cambiado la
 * bandera, el reto o la membresía.
 */
export async function applyPresentialCheckIn(
  ctx: CommandContext,
  input: PresentialInput,
  { settings }: { settings: GamificationSettings },
): Promise<void> {
  const now = input.now ?? new Date();
  const occasionTitle = input.occasion.title;
  const rows = await ctx.tx
    .select()
    .from(challenge)
    .where(and(eq(challenge.occasionId, input.occasion.id), eq(challenge.kind, "PRESENTIAL")))
    .for("share");
  for (const row of rows) {
    const existing = await existingParticipation(ctx, row.id, input.checkIn.personId);
    const entry: PresentialEntry = { row, checkIn: input.checkIn, settings, now };
    switch (input.outcome) {
      case "REJECTED":
        if (existing?.status === "PENDING") {
          const reason = input.rejectionReason ?? t("T-2579", { actividad: occasionTitle });
          await rejectPending(ctx, row, existing, reason, now);
        }
        break;
      case "CANCELLED": {
        const reason = t("T-2580", { actividad: occasionTitle, motivo: input.reason ?? "" });
        if (existing?.status === "COMPLETED") {
          await annulCompleted(ctx, row, existing, reason, now);
        } else if (existing?.status === "PENDING") {
          await rejectPending(ctx, row, existing, reason, now);
        }
        break;
      }
      case "PENDING":
        if (!existing && (await admitsCheckIn(ctx, entry, null))) {
          await reserveFromCheckIn(ctx, entry);
        }
        break;
      case "APPROVED":
        if (existing?.status === "PENDING") {
          await confirmPending(ctx, row, existing, input.checkIn.id, now);
        } else if (
          (!existing || existing.status === "REJECTED") &&
          (await admitsCheckIn(ctx, entry, existing))
        ) {
          await completeFromCheckIn(ctx, entry, existing);
        }
        break;
    }
  }
}

interface PresentialEntry {
  row: ChallengeRow;
  checkIn: CheckInRow;
  settings: GamificationSettings;
  now: Date;
}

/** Una participación nueva pide bandera, reto abierto al momento del registro y público. */
async function admitsCheckIn(
  ctx: CommandContext,
  { row, checkIn, settings }: PresentialEntry,
  existing: ParticipationRow | null,
): Promise<boolean> {
  if (!settings.enabled || challengeState(row, checkIn.at) !== "OPEN") {
    return false;
  }
  return (
    existing !== null ||
    audienceIncludes(row, await resolveMemberContext(checkIn.personId, row.termId, ctx.tx))
  );
}

async function insertFromCheckIn(
  ctx: CommandContext,
  { row, checkIn, now }: PresentialEntry,
  status: "PENDING" | "COMPLETED",
): Promise<ParticipationRow> {
  return writtenRow(
    ctx.tx
      .insert(challengeParticipation)
      .values({
        challengeId: row.id,
        personId: checkIn.personId,
        requestId: `checkin:${checkIn.id}`,
        status,
        submittedAt: now,
        checkInId: checkIn.id,
      })
      .returning(),
  );
}

async function reserveFromCheckIn(ctx: CommandContext, entry: PresentialEntry): Promise<void> {
  const { row, settings, now } = entry;
  const boosts = await challengeBoosts(ctx.tx, entry.checkIn.personId, row.id, now);
  const created = await insertFromCheckIn(ctx, entry, "PENDING");
  const request = rewardInput(row, created, boosts, now);
  const { reward: reserved } = await reserveReward(ctx, request, settings.caps);
  await updateParticipation(ctx, created.id, { rewardId: reserved.id }, now);
  await auditParticipation(ctx, row, created, "PENDING");
}

/** Asistencia aprobada sin reserva pendiente: crea la participación o revive la rechazada. */
async function completeFromCheckIn(
  ctx: CommandContext,
  entry: PresentialEntry,
  rejected: ParticipationRow | null,
): Promise<void> {
  const { row, settings, now } = entry;
  const boosts = await challengeBoosts(ctx.tx, entry.checkIn.personId, row.id, now);
  const participation = rejected ?? (await insertFromCheckIn(ctx, entry, "COMPLETED"));
  const request = rewardInput(row, participation, boosts, now);
  const reasons = rewardReasons(row, request);
  let granted: RewardRow;
  if (rejected?.rewardId) {
    await rereserveReward(ctx, rejected.rewardId, request, settings.caps, now);
    granted = await grantReward(ctx, rejected.rewardId, reasons, now);
  } else {
    granted = (await reserveAndGrantReward(ctx, request, settings.caps, reasons)).reward;
  }
  const completed = await decideParticipation(
    ctx,
    participation.id,
    { status: "COMPLETED", reason: null, rewardId: granted.id },
    now,
  );
  await auditParticipation(ctx, row, completed, "COMPLETED");
  await emitCompleted(ctx, row, completed, granted);
}

async function confirmPending(
  ctx: CommandContext,
  row: ChallengeRow,
  pending: ParticipationRow,
  checkInId: string,
  now: Date,
): Promise<void> {
  if (!pending.rewardId) {
    return;
  }
  const granted = await grantReserved(ctx, row, pending.rewardId, now);
  await decideParticipation(ctx, pending.id, { status: "COMPLETED", checkInId }, now);
  await auditParticipation(ctx, row, pending, "COMPLETED");
  await emitCompleted(ctx, row, pending, granted);
}

async function rejectPending(
  ctx: CommandContext,
  row: ChallengeRow,
  pending: ParticipationRow,
  reason: string,
  now: Date,
): Promise<void> {
  if (pending.rewardId) {
    await releaseReward(ctx, pending.rewardId, reason);
  }
  await decideParticipation(ctx, pending.id, { status: "REJECTED", reason }, now);
  await auditParticipation(ctx, row, pending, "REJECTED");
  await emitRejected(ctx, row, pending, reason);
}

async function annulCompleted(
  ctx: CommandContext,
  row: ChallengeRow,
  completed: ParticipationRow,
  reason: string,
  now: Date,
): Promise<void> {
  if (completed.rewardId) {
    await reverseReward(ctx, completed.rewardId, reason, now);
  }
  await decideParticipation(ctx, completed.id, { status: "ANNULLED", reason }, now);
  await auditParticipation(ctx, row, completed, "ANNULLED");
}

async function auditParticipation(
  ctx: CommandContext,
  row: ChallengeRow,
  participation: ParticipationRow,
  status: ParticipationStatus,
): Promise<void> {
  await ctx.audit({
    action: `challenge.${status === "COMPLETED" ? "completed" : status === "REJECTED" ? "rejected" : "annulled"}`,
    entityType: "challenge_participation",
    entityId: participation.id,
    before: { status: participation.status },
    after: { status, challengeId: row.id, personId: participation.personId },
  });
}
