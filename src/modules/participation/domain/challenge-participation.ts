import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import {
  challengeCompleted,
  challengeRejected,
  evidenceProcess,
} from "@/domain-events/participation";
import { lockOpenTermPoints } from "@/modules/terms";
import { t, tLabels } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import type {
  BoosterKind,
  CampaignPercent,
  ParticipationStatus,
  RewardBreakdown,
  SubmitDenial,
} from "../gamification-types";
import {
  challenge,
  challengeEvidenceFile,
  challengeParticipation,
  challengeParticipationStatus,
  challengeQuestion,
  type checkIn,
  reward,
} from "../schema";
import {
  type AdminParticipantRow,
  activeCampaignFor,
  type ChallengeRow,
  findTargetedBooster,
  listParticipantRows,
  type ParticipationRow,
} from "./challenges";
import { audienceIncludes, boosterPercent, challengeState, gradeTrivia } from "./gamification-pure";
import type { GamificationSettings, MemberContext } from "./member-context";
import { resolveMemberContext } from "./member-context";
import type { OccasionRow } from "./occasions";
import {
  grantReward,
  type ReserveRewardInput,
  type RewardRow,
  releaseReward,
  rereserveReward,
  reserveAndGrantReward,
  reserveReward,
  reverseReward,
} from "./rewards";

// Participaciones en retos (ADR-067): la trivia se califica y premia en el momento; la evidencia
// queda pendiente con el premio reservado hasta la revisión de GH; el reto presencial sigue el
// ciclo del check-in de su ocasión. `requestId` absorbe los reintentos.

export type { ParticipationRow } from "./challenges";

// Tipo local (no importar de./check-ins: sería un ciclo, check-ins llama a applyPresentialCheckIn).
type CheckInRow = typeof checkIn.$inferSelect;

export type { SubmitDenial };

export type SubmitResult =
  | {
      ok: true;
      participation: ParticipationRow;
      reward: RewardRow | null;
      breakdown: RewardBreakdown | null;
    }
  | { ok: false; reason: SubmitDenial };

/** Lo apuntado al reto. */
interface RewardBoosts {
  booster: { id: string; kind: BoosterKind } | null;
  campaign: { id: string; percent: CampaignPercent } | null;
}

/** Lo que el wrapper resuelve antes de la transacción: contexto del miembro, bandera y premios. */
interface SubmitContext extends RewardBoosts {
  member: MemberContext | null;
  settings: GamificationSettings;
}

/**
 * Señal para el wrapper: el unique (reto, persona) decidió el duplicado. El de (reto, requestId) ya
 * no cruza personas, porque el `requestId` se guarda con la suya (ADR-118).
 */
export class ChallengeAlreadySubmitted extends Error {
  constructor() {
    super("participación repetida");
    this.name = "ChallengeAlreadySubmitted";
  }
}

async function lockTerm(ctx: CommandContext, termId: string): Promise<boolean> {
  try {
    await lockOpenTermPoints(ctx.tx, termId);
    return true;
  } catch (error) {
    if (error instanceof DomainError && error.message === t("T-629")) {
      return false;
    }
    throw error;
  }
}

// FOR SHARE en el camino del miembro (ADR-035): las entregas no se serializan entre sí; una
// mutación admin (FOR UPDATE en challenges.ts) sí espera a las lecturas en curso.
async function challengeForShare(ctx: CommandContext, id: string): Promise<ChallengeRow | null> {
  const [row] = await ctx.tx
    .select()
    .from(challenge)
    .where(eq(challenge.id, id))
    .for("share")
    .limit(1);
  return row ?? null;
}

async function existingParticipation(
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

async function rewardOf(ctx: CommandContext, rewardId: string | null): Promise<RewardRow | null> {
  if (!rewardId) {
    return null;
  }
  const [row] = await ctx.tx.select().from(reward).where(eq(reward.id, rewardId)).limit(1);
  return row ?? null;
}

/** Breakdown reconstruido del premio guardado, para el replay idempotente. */
function breakdownOf(row: RewardRow): RewardBreakdown {
  const extraRequested = Math.floor(
    (row.basePoints * Math.min(row.personalPercent + row.campaignPercent, 100)) / 100,
  );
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

function rewardReasons(
  row: ChallengeRow,
  percents: { personalPercent: number; campaignPercent: number },
): { base: string; extra: string } {
  return {
    base: t("T-2469", { reto: row.title }),
    extra: t("T-2470", {
      porcentaje: Math.min(percents.personalPercent + percents.campaignPercent, 100),
      origen: row.title,
    }),
  };
}

function rewardInput(
  row: ChallengeRow,
  participation: ParticipationRow,
  { booster, campaign }: RewardBoosts,
  now: Date,
): ReserveRewardInput {
  return {
    personId: participation.personId,
    termId: row.termId,
    source: "CHALLENGE",
    participationId: participation.id,
    base: row.basePoints,
    boosterItemId: booster?.id ?? null,
    expectedTarget: { challengeId: row.id },
    personalPercent: booster ? boosterPercent(booster.kind) : 0,
    campaignId: campaign?.id ?? null,
    campaignPercent: campaign?.percent ?? 0,
    now,
  };
}

/** Entrega una reserva anterior: el motivo lleva los porcentajes guardados al reservar. */
async function grantReserved(
  ctx: CommandContext,
  row: ChallengeRow,
  rewardId: string,
  now: Date,
): Promise<RewardRow> {
  const reserved = await rewardOf(ctx, rewardId);
  const reasons = rewardReasons(row, reserved ?? { personalPercent: 0, campaignPercent: 0 });
  return grantReward(ctx, rewardId, reasons, now);
}

async function updateParticipation(
  ctx: CommandContext,
  id: string,
  values: Partial<typeof challengeParticipation.$inferInsert>,
  now: Date,
): Promise<ParticipationRow> {
  const [updated] = await ctx.tx
    .update(challengeParticipation)
    .set({ ...values, updatedAt: now })
    .where(eq(challengeParticipation.id, id))
    .returning();
  if (!updated) {
    throw new Error("No se pudo actualizar la participación");
  }
  return updated;
}

/** Cierra la participación a nombre de quien ejecuta el comando. */
function decideParticipation(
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

async function emitCompleted(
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

async function emitRejected(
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

/** Guardas comunes a las entregas del miembro, en el orden del flujo. */
async function submissionGate(
  ctx: CommandContext,
  input: { challengeId: string; personId: string; requestId: string; now?: Date | undefined },
  context: SubmitContext,
): Promise<{ ok: true; row: ChallengeRow; now: Date } | { ok: false; reason: SubmitDenial }> {
  if (!context.settings.enabled) {
    return { ok: false, reason: "DISABLED" };
  }
  const row = await challengeForShare(ctx, input.challengeId);
  if (!row || row.status !== "PUBLISHED") {
    return { ok: false, reason: "NOT_FOUND" };
  }
  if (!(await lockTerm(ctx, row.termId))) {
    return { ok: false, reason: "TERM_CLOSED" };
  }
  const now = input.now ?? new Date();
  if (challengeState(row, now) !== "OPEN") {
    return { ok: false, reason: "NOT_OPEN" };
  }
  if (!audienceIncludes(row, context.member)) {
    return { ok: false, reason: "NOT_ELIGIBLE" };
  }
  return { ok: true, row, now };
}

/** Replay por requestId: devuelve lo que quedó guardado, sin tocar nada. */
async function replayResult(
  ctx: CommandContext,
  participation: ParticipationRow,
): Promise<SubmitResult> {
  const rewardRow = await rewardOf(ctx, participation.rewardId);
  return {
    ok: true,
    participation,
    reward: rewardRow,
    breakdown: rewardRow ? breakdownOf(rewardRow) : null,
  };
}

/**
 * Lleva a la persona porque el navegador guarda el `requestId` por pestaña y el índice único es
 * (reto, requestId): sin ella, una entrega le cerraría el reto a la siguiente en la misma pestaña.
 */
function submissionRequestId(personId: string, requestId: string): string {
  return `${personId}:${requestId}`;
}

/** El replay compara el contenido guardado, incluso tras cerrar el reto o procesar sus imágenes. */
export async function replaySubmission(
  ctx: CommandContext,
  input: {
    challengeId: string;
    personId: string;
    requestId: string;
    answers?: number[];
    text?: string;
    keys?: string[];
  },
): Promise<SubmitResult | null> {
  const existing = await existingParticipation(ctx, input.challengeId, input.personId);
  if (!existing) return null;
  // Las entregas anteriores a la regla 18 guardaron el `requestId` tal como llegó.
  const sameRequest =
    existing.requestId === submissionRequestId(input.personId, input.requestId) ||
    existing.requestId === input.requestId;
  if (!sameRequest) return { ok: false, reason: "ALREADY" };
  let matches = false;
  if (input.answers) {
    matches = JSON.stringify(existing.answers) === JSON.stringify(input.answers);
  } else if (input.text !== undefined) {
    const files = await ctx.tx
      .select({ key: challengeEvidenceFile.objectKey })
      .from(challengeEvidenceFile)
      .where(eq(challengeEvidenceFile.participationId, existing.id))
      .orderBy(asc(challengeEvidenceFile.ordinal));
    matches =
      existing.evidenceText === input.text.trim() &&
      JSON.stringify(files.map((file) => file.key)) ===
        JSON.stringify([...new Set(input.keys ?? [])]);
  }
  // REQUEST_CONFLICT y no INVALID_INPUT: la pantalla pide recargar, no volver a responder (ADR-122).
  return matches ? replayResult(ctx, existing) : { ok: false, reason: "REQUEST_CONFLICT" };
}

async function lockSubmission(
  ctx: CommandContext,
  challengeId: string,
  personId: string,
): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`submission:${challengeId}:${personId}`}, 0))`,
  );
}

/** El duplicado aborta la transacción: el wrapper lee la fila y devuelve ALREADY. */
async function insertSubmission(
  ctx: CommandContext,
  input: { challengeId: string; personId: string; requestId: string },
  values: Omit<
    typeof challengeParticipation.$inferInsert,
    "challengeId" | "personId" | "requestId"
  >,
): Promise<ParticipationRow> {
  try {
    const [created] = await ctx.tx
      .insert(challengeParticipation)
      .values({
        ...values,
        challengeId: input.challengeId,
        personId: input.personId,
        requestId: submissionRequestId(input.personId, input.requestId),
      })
      .returning();
    if (!created) {
      throw new Error("No se pudo guardar la entrega");
    }
    return created;
  } catch (error) {
    if (
      isUniqueViolation(error, "challenge_participation_unique") ||
      isUniqueViolation(error, "challenge_participation_request_unique")
    ) {
      throw new ChallengeAlreadySubmitted();
    }
    throw error;
  }
}

function answersEveryQuestion(
  answers: number[],
  questions: Array<{ options: readonly unknown[] }>,
): boolean {
  return (
    answers.length === questions.length &&
    questions.every(({ options }, index) => {
      const answer = answers[index] ?? -1;
      return Number.isInteger(answer) && answer >= 0 && answer < options.length;
    })
  );
}

export async function submitTrivia(
  ctx: CommandContext,
  input: {
    challengeId: string;
    personId: string;
    requestId: string;
    answers: number[];
    now?: Date | undefined;
  },
  context: SubmitContext,
): Promise<SubmitResult> {
  await lockSubmission(ctx, input.challengeId, input.personId);
  const replay = await replaySubmission(ctx, input);
  if (replay) return replay;
  const gate = await submissionGate(ctx, input, context);
  if (!gate.ok) {
    return gate;
  }
  const { row, now } = gate;
  if (row.kind !== "TRIVIA") {
    return { ok: false, reason: "INVALID_INPUT" };
  }
  const questions = await ctx.tx
    .select()
    .from(challengeQuestion)
    .where(eq(challengeQuestion.challengeId, row.id))
    .orderBy(asc(challengeQuestion.ordinal));
  if (!answersEveryQuestion(input.answers, questions)) {
    return { ok: false, reason: "INCOMPLETE" };
  }
  const passPercent = row.passPercent ?? 100;
  const { score, total, passed } = gradeTrivia(
    input.answers,
    questions.map((question) => question.correctIndex),
    passPercent,
  );
  const reason = passed ? null : t("T-2423", { porcentaje: passPercent, aciertos: score, total });
  const created = await insertSubmission(ctx, input, {
    status: passed ? "COMPLETED" : "REJECTED",
    submittedAt: now,
    answers: input.answers,
    score,
    passed,
    reason,
    decidedAt: now,
    decidedById: ctx.actor.personId,
  });
  await ctx.audit({
    action: "challenge.submitted",
    entityType: "challenge_participation",
    entityId: created.id,
    after: {
      challengeId: row.id,
      personId: input.personId,
      kind: row.kind,
      score,
      total,
      passed,
    },
  });
  if (reason !== null) {
    await emitRejected(ctx, row, created, reason);
    return { ok: true, participation: created, reward: null, breakdown: null };
  }
  const request = rewardInput(row, created, context, now);
  const { reward: granted, breakdown } = await reserveAndGrantReward(
    ctx,
    request,
    context.settings.caps,
    rewardReasons(row, request),
  );
  const participation = await updateParticipation(ctx, created.id, { rewardId: granted.id }, now);
  await emitCompleted(ctx, row, participation, granted);
  return { ok: true, participation, reward: granted, breakdown };
}

export const EVIDENCE_TEXT_MIN = 20;
export const EVIDENCE_TEXT_MAX = 1000;

export async function submitEvidence(
  ctx: CommandContext,
  input: {
    challengeId: string;
    personId: string;
    requestId: string;
    text: string;
    /** Objetos ya verificados por el wrapper (HEAD del bucket). */
    files: Array<{ key: string; contentType: string; byteSize: number }>;
    now?: Date | undefined;
  },
  context: SubmitContext,
): Promise<SubmitResult> {
  await lockSubmission(ctx, input.challengeId, input.personId);
  const replay = await replaySubmission(ctx, {
    ...input,
    keys: input.files.map((file) => file.key),
  });
  if (replay) return replay;
  const gate = await submissionGate(ctx, input, context);
  if (!gate.ok) {
    return gate;
  }
  const { row, now } = gate;
  if (row.kind !== "EVIDENCE") {
    return { ok: false, reason: "INVALID_INPUT" };
  }
  const text = input.text.trim();
  if (
    text.length < EVIDENCE_TEXT_MIN ||
    text.length > EVIDENCE_TEXT_MAX ||
    input.files.length > 3
  ) {
    return { ok: false, reason: "INVALID_INPUT" };
  }
  const created = await insertSubmission(ctx, input, {
    status: "PENDING",
    submittedAt: now,
    evidenceText: text,
  });
  if (input.files.length > 0) {
    const files = await ctx.tx
      .insert(challengeEvidenceFile)
      .values(
        input.files.map((file, index) => ({
          participationId: created.id,
          ordinal: index + 1,
          objectKey: file.key,
          contentType: file.contentType,
          byteSize: file.byteSize,
        })),
      )
      .returning({ id: challengeEvidenceFile.id });
    for (const file of files) {
      await ctx.emit(
        eventOf(evidenceProcess, { fileId: file.id }, { dedupeKey: `evidence:${file.id}` }),
      );
    }
  }
  const { reward: reserved, breakdown } = await reserveReward(
    ctx,
    rewardInput(row, created, context, now),
    context.settings.caps,
  );
  const participation = await updateParticipation(ctx, created.id, { rewardId: reserved.id }, now);
  await ctx.audit({
    action: "challenge.submitted",
    entityType: "challenge_participation",
    entityId: created.id,
    after: {
      challengeId: row.id,
      personId: input.personId,
      kind: row.kind,
      files: input.files.length,
    },
  });
  return { ok: true, participation, reward: reserved, breakdown };
}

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
  const actividad = input.occasion.title;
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
          const reason = input.rejectionReason ?? t("T-2579", { actividad });
          await rejectPending(ctx, row, existing, reason, now);
        }
        break;
      case "CANCELLED": {
        const reason = t("T-2580", { actividad, motivo: input.reason ?? "" });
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
  { row, checkIn: entry, settings }: PresentialEntry,
  existing: ParticipationRow | null,
): Promise<boolean> {
  if (!settings.enabled || challengeState(row, entry.at) !== "OPEN") {
    return false;
  }
  return (
    existing !== null ||
    audienceIncludes(row, await resolveMemberContext(entry.personId, row.termId, ctx.tx))
  );
}

// Solo lo apuntado al reto: un booster o campaña sobre la ocasión potencia el premio de la
// asistencia (reward CHECKIN, G-T4), no el del reto.
async function challengeBoosts(
  ctx: CommandContext,
  { row, checkIn: entry, now }: PresentialEntry,
): Promise<RewardBoosts> {
  const target = { challengeId: row.id };
  return {
    booster: await findTargetedBooster(ctx.tx, entry.personId, target, now),
    campaign: await activeCampaignFor(ctx.tx, target, now),
  };
}

async function insertFromCheckIn(
  ctx: CommandContext,
  { row, checkIn: entry, now }: PresentialEntry,
  values: { status: ParticipationStatus; decidedAt?: Date; decidedById?: string | null },
): Promise<ParticipationRow> {
  const [created] = await ctx.tx
    .insert(challengeParticipation)
    .values({
      ...values,
      challengeId: row.id,
      personId: entry.personId,
      requestId: `checkin:${entry.id}`,
      submittedAt: now,
      checkInId: entry.id,
    })
    .returning();
  if (!created) {
    throw new Error("No se pudo registrar la participación");
  }
  return created;
}

async function reserveFromCheckIn(ctx: CommandContext, entry: PresentialEntry): Promise<void> {
  const { row, settings, now } = entry;
  const boosts = await challengeBoosts(ctx, entry);
  const created = await insertFromCheckIn(ctx, entry, { status: "PENDING" });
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
  const boosts = await challengeBoosts(ctx, entry);
  const participation =
    rejected ??
    (await insertFromCheckIn(ctx, entry, {
      status: "COMPLETED",
      decidedAt: now,
      decidedById: ctx.actor.personId,
    }));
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

/** Bloquea la participación que se va a decidir; T-676 nombra el estado en que ya está. */
async function lockForDecision(
  ctx: CommandContext,
  id: string,
  expected: ParticipationStatus,
): Promise<ParticipationRow> {
  const [participation] = await ctx.tx
    .select()
    .from(challengeParticipation)
    .where(eq(challengeParticipation.id, id))
    .for("update")
    .limit(1);
  if (!participation) {
    throw new DomainError(t("T-032"));
  }
  const { status } = participation;
  if (status !== expected) {
    const label = tLabels("T-3266", challengeParticipationStatus.enumValues)[status] ?? status;
    throw new DomainError(t("T-676", { estado: label.toLowerCase() }));
  }
  return participation;
}

function requireReason(reason: string | null | undefined): string {
  const clean = reason?.trim();
  if (!clean) {
    throw new DomainError(t("T-2564"), "reason");
  }
  return clean;
}

/** Revisión de GH sobre una entrega pendiente: aprobar entrega el premio; rechazar lo libera. */
export async function reviewParticipation(
  ctx: CommandContext,
  input: {
    participationId: string;
    decision: "APPROVE" | "REJECT";
    reason?: string | null | undefined;
    now?: Date | undefined;
  },
  _context: { settings: GamificationSettings },
): Promise<void> {
  const now = input.now ?? new Date();
  const participation = await lockForDecision(ctx, input.participationId, "PENDING");
  const row = await challengeForShare(ctx, participation.challengeId);
  // La revisión decide entregas de evidencia, las de su bandeja: la guarda del envío. La presencial
  // pendiente la decide su asistencia; acá se trata como inexistente.
  if (row?.kind !== "EVIDENCE") {
    throw new DomainError(t("T-032"));
  }
  if (input.decision === "APPROVE") {
    const granted = participation.rewardId
      ? await grantReserved(ctx, row, participation.rewardId, now)
      : null;
    await decideParticipation(ctx, participation.id, { status: "COMPLETED" }, now);
    await ctx.audit({
      action: "challenge.reviewed",
      entityType: "challenge_participation",
      entityId: participation.id,
      before: { status: "PENDING" },
      after: { status: "COMPLETED", challengeId: row.id },
    });
    if (granted) {
      await emitCompleted(ctx, row, participation, granted);
    }
    return;
  }
  const reason = requireReason(input.reason);
  if (participation.rewardId) {
    await releaseReward(ctx, participation.rewardId, reason);
  }
  await decideParticipation(ctx, participation.id, { status: "REJECTED", reason }, now);
  await ctx.audit({
    action: "challenge.reviewed",
    entityType: "challenge_participation",
    entityId: participation.id,
    before: { status: "PENDING" },
    after: { status: "REJECTED", challengeId: row.id, reason },
  });
  await emitRejected(ctx, row, participation, reason);
}

/** Anula un premio entregado: reversión con motivo; el step-up lo exige la acción (T-2586). */
export async function annulParticipation(
  ctx: CommandContext,
  participationId: string,
  reason: string,
  now = new Date(),
): Promise<void> {
  const participation = await lockForDecision(ctx, participationId, "COMPLETED");
  const cleanReason = requireReason(reason);
  if (participation.rewardId) {
    await reverseReward(ctx, participation.rewardId, cleanReason, now);
  }
  await decideParticipation(
    ctx,
    participation.id,
    { status: "ANNULLED", reason: cleanReason },
    now,
  );
  await ctx.audit({
    action: "challenge.annulled",
    entityType: "challenge_participation",
    entityId: participation.id,
    before: { status: "COMPLETED" },
    after: { status: "ANNULLED", reason: cleanReason },
  });
}

// Lecturas.

interface PendingReviewRow extends AdminParticipantRow {
  challenge: { id: string; title: string; kind: ChallengeRow["kind"] };
}

/** Entregas de evidencia del término por revisar (o todas), de la más vieja a la más nueva. */
export async function listPendingReviews(
  termId: string,
  options: { all?: boolean } = {},
): Promise<PendingReviewRow[]> {
  const db = getDb();
  const termChallenges = db
    .select({ id: challenge.id })
    .from(challenge)
    .where(and(eq(challenge.termId, termId), eq(challenge.kind, "EVIDENCE")));
  const rows = await listParticipantRows(
    db,
    and(
      inArray(challengeParticipation.challengeId, termChallenges),
      options.all ? undefined : eq(challengeParticipation.status, "PENDING"),
    ),
  );
  if (rows.length === 0) {
    return [];
  }
  const challenges = await db
    .select({ id: challenge.id, title: challenge.title, kind: challenge.kind })
    .from(challenge)
    .where(
      inArray(
        challenge.id,
        rows.map((row) => row.participation.challengeId),
      ),
    );
  const byId = new Map(challenges.map((row) => [row.id, row]));
  return rows.map((row) => ({
    ...row,
    challenge: byId.get(row.participation.challengeId) ?? {
      id: row.participation.challengeId,
      title: "",
      kind: "EVIDENCE" as const,
    },
  }));
}

/** Todas las participaciones de una persona (para Mis datos, G-T6). */
export async function listParticipationsForPerson(personId: string): Promise<ParticipationRow[]> {
  return getDb()
    .select()
    .from(challengeParticipation)
    .where(eq(challengeParticipation.personId, personId))
    .orderBy(asc(challengeParticipation.submittedAt));
}
