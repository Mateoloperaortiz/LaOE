import { eq } from "drizzle-orm";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { type boosterItem, type checkIn, reward } from "../schema";
import { activeCampaignFor, findTargetedBooster } from "./challenges";
import { boosterPercent, isVoluntaryOccasion } from "./gamification-pure";
import type { GamificationSettings } from "./member-context";
import type { OccasionRow } from "./occasions";
import {
  grantReward,
  type ReserveRewardInput,
  releaseReward,
  rereserveReward,
  reserveReward,
  reverseReward,
} from "./rewards";

// Asistencia impulsada (ADR-067): el booster apuntado a la ocasión o la campaña vigente suma un
// extra. La base la acredita `creditCheckIn` fuera del cupo; aquí solo se mueve el extra.

export type CheckInBoostOutcome = "APPROVED" | "PENDING" | "REJECTED" | "CANCELLED";

// El tipo sale del schema y no de check-ins.ts: ese módulo importa este gancho.
type CheckInRow = typeof checkIn.$inferSelect;

interface CheckInBoostInput {
  checkIn: CheckInRow;
  occasion: OccasionRow;
  outcome: CheckInBoostOutcome;
  /** Selección propia validada por el check-in; conserva lo pedido aunque haya perdido la carrera. */
  selectedBooster?: Pick<typeof boosterItem.$inferSelect, "id" | "kind"> | undefined;
  reason?: string | null | undefined;
  now?: Date | undefined;
}

export async function applyCheckInBoost(
  ctx: CommandContext,
  input: CheckInBoostInput,
  context: { settings: GamificationSettings },
): Promise<void> {
  const { occasion: row, outcome } = input;
  const now = input.now ?? new Date();
  const [existing] = await ctx.tx
    .select()
    .from(reward)
    .where(eq(reward.checkInId, input.checkIn.id))
    .limit(1);

  if (outcome === "REJECTED" || outcome === "CANCELLED") {
    if (existing) await undoBoost(ctx, input, existing, now);
    return;
  }
  // Una reserva previa ya guardó su booster y su campaña: confirmarla no vuelve a buscarlos
  // (el booster quedó RESERVED y `findTargetedBooster` solo mira los AVAILABLE).
  if (existing?.status === "RESERVED") {
    if (outcome === "APPROVED") {
      const percent = existing.personalPercent + existing.campaignPercent;
      await grantReward(ctx, existing.id, boostReasons(row, percent), now);
    }
    return;
  }
  if (existing && existing.status !== "RELEASED") {
    return;
  }
  const reserveInput = await findBoost(ctx, input, context.settings, now);
  if (!reserveInput) {
    return;
  }
  const reasons = boostReasons(row, reserveInput.personalPercent + reserveInput.campaignPercent);
  const { caps } = context.settings;
  if (outcome === "APPROVED" && existing) {
    // Reaprobación tras un rechazo: el unique por checkInId no admite otra fila.
    await rereserveReward(ctx, existing.id, reserveInput, caps, now);
    await grantReward(ctx, existing.id, reasons, now);
    return;
  }
  const reserved = await reserveReward(ctx, reserveInput, caps);
  if (outcome === "APPROVED") {
    await grantReward(ctx, reserved.reward.id, reasons, now);
  }
}

/** Rechazar suelta la reserva; anular, además, revierte el extra ya acreditado. */
async function undoBoost(
  ctx: CommandContext,
  { outcome, occasion, reason }: CheckInBoostInput,
  existing: typeof reward.$inferSelect,
  now: Date,
): Promise<void> {
  if (existing.status === "RESERVED") {
    // Rechazar no exige motivo: sin él, el premio dice lo mismo que la entrega del reto presencial.
    const fallback = outcome === "REJECTED" ? t("T-2579", { actividad: occasion.title }) : "";
    await releaseReward(ctx, existing.id, reason ?? fallback);
  } else if (existing.status === "GRANTED" && outcome === "CANCELLED") {
    await reverseReward(ctx, existing.id, reason ?? "", now);
  }
}

function boostReasons(occasion: OccasionRow, percent: number): { base: string; extra: string } {
  return {
    base: "",
    extra: t("T-2470", { porcentaje: Math.min(percent, 100), origen: occasion.title }),
  };
}

/** El extra que le toca a la asistencia por su booster o por la campaña, o `null` si no hay. */
async function findBoost(
  ctx: CommandContext,
  { checkIn: current, occasion: row, selectedBooster }: CheckInBoostInput,
  settings: GamificationSettings,
  now: Date,
): Promise<ReserveRewardInput | null> {
  // La bandera frena reservas nuevas; confirmar, liberar y revertir una anterior sigue válido.
  if (!settings.enabled || !isVoluntaryOccasion(row) || row.points <= 0) {
    return null;
  }
  const target = { occasionId: row.id };
  // En serie: una transacción es una sola conexión y pg no admite consultas simultáneas sobre ella.
  const booster =
    selectedBooster ?? (await findTargetedBooster(ctx.tx, current.personId, target, now));
  const campaign = await activeCampaignFor(ctx.tx, target, now);
  if (!booster && !campaign) {
    return null;
  }
  return {
    personId: current.personId,
    termId: row.termId,
    source: "CHECKIN",
    checkInId: current.id,
    base: row.points,
    boosterItemId: booster?.id ?? null,
    expectedTarget: target,
    personalPercent: booster ? boosterPercent(booster.kind) : 0,
    campaignId: campaign?.id ?? null,
    campaignPercent: campaign?.percent ?? 0,
    now,
  };
}
