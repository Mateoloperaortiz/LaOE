import { asc, eq, sql } from "drizzle-orm";
import { isUniqueViolation } from "@/db/errors";
import { writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { evidenceProcess } from "@/domain-events/participation";
import { t } from "@/shared/copy";
import type { RewardBreakdown, SubmitDenial } from "../gamification-types";
import { challengeEvidenceFile, challengeParticipation, challengeQuestion } from "../schema";
import {
  challengeForShare,
  emitCompleted,
  emitRejected,
  existingParticipation,
  rewardInput,
  rewardOf,
  rewardReasons,
  updateParticipation,
} from "./challenge-participation";
import type { ChallengeRow, ParticipationRow } from "./challenges";
import { EVIDENCE_MAX_FILES } from "./evidence";
import { audienceIncludes, challengeState, gradeTrivia } from "./gamification-pure";
import { lockTermIfOpen } from "./locks";
import { breakdownOf } from "./member-challenges";
import type { GamificationSettings, MemberContext } from "./member-context";
import { type RewardBoosts, type RewardRow, reserveAndGrantReward, reserveReward } from "./rewards";

export type SubmitResult =
  | {
      ok: true;
      participation: ParticipationRow;
      reward: RewardRow | null;
      breakdown: RewardBreakdown | null;
    }
  | { ok: false; reason: SubmitDenial };

/** Lo que el wrapper resuelve antes de la transacción: contexto del miembro, bandera y premios. */
interface SubmitContext extends RewardBoosts {
  member: MemberContext | null;
  settings: GamificationSettings;
}

/**
 * Señal para el wrapper: el unique (reto, persona) decidió el duplicado. El de (reto, requestId) no
 * cruza personas, porque el `requestId` se guarda con la suya (ADR-118).
 */
export class ChallengeAlreadySubmitted extends Error {
  constructor() {
    super("participación repetida");
    this.name = "ChallengeAlreadySubmitted";
  }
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
  if (!(await lockTermIfOpen(ctx.tx, row.termId))) {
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
    return await writtenRow(
      ctx.tx
        .insert(challengeParticipation)
        .values({
          ...values,
          challengeId: input.challengeId,
          personId: input.personId,
          requestId: submissionRequestId(input.personId, input.requestId),
        })
        .returning(),
    );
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
    input.files.length > EVIDENCE_MAX_FILES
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
