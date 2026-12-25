"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type CommandActor, requireActorContext } from "@/app/_lib/actor";
import {
  ChallengeAlreadySubmitted,
  type ChallengeSubmitReply,
  discardEvidenceUploadAs,
  EVIDENCE_KEY_PATTERN,
  EVIDENCE_MAX_FILES,
  type SubmitResult,
  submitEvidenceAs,
  submitTriviaAs,
  TRIVIA_MAX_OPTIONS,
  TRIVIA_MAX_QUESTIONS,
} from "@/modules/participation";
import { DomainError } from "@/shared/lib/errors";
import { generatedIdSchema } from "@/shared/lib/record-id";

// El `requestId` hace idempotente repetir una entrega (ADR-067).

const answerSchema = z.number().int().min(0).lt(TRIVIA_MAX_OPTIONS);

const triviaSchema = z.object({
  challengeId: generatedIdSchema,
  requestId: z.string().uuid(),
  answers: z.array(answerSchema).min(1).max(TRIVIA_MAX_QUESTIONS),
});

const evidenceSchema = z.object({
  challengeId: generatedIdSchema,
  requestId: z.string().uuid(),
  text: z.string().max(4_000),
  keys: z.array(z.string().regex(EVIDENCE_KEY_PATTERN)).max(EVIDENCE_MAX_FILES),
});

const discardSchema = z.object({ key: z.string().regex(EVIDENCE_KEY_PATTERN) });

function toReply(result: SubmitResult): ChallengeSubmitReply {
  if (!result.ok) {
    return { ok: false, reason: result.reason };
  }
  const { status, reason, score, answers } = result.participation;
  const reply: ChallengeSubmitReply = {
    ok: true,
    status: status === "ANNULLED" ? "PENDING" : status,
    reason,
  };
  if (score !== null) {
    reply.score = score;
  }
  if (answers) {
    reply.total = answers.length;
  }
  if (result.reward) {
    reply.points = result.reward.baseGranted + result.reward.extraPoints;
  }
  return reply;
}

function revalidate(challengeId: string): void {
  revalidatePath("/app");
  revalidatePath("/app/gh-points");
  revalidatePath("/app/gh-points/retos");
  revalidatePath(`/app/gh-points/retos/${challengeId}`);
}

async function submit<Input extends { challengeId: string }>(
  schema: z.ZodType<Input>,
  input: unknown,
  command: (actor: CommandActor, input: Input) => Promise<SubmitResult>,
): Promise<ChallengeSubmitReply> {
  const actor = await requireActorContext("/app/gh-points/retos");
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "INVALID_INPUT" };
  }
  try {
    const result = await command(actor, parsed.data);
    if (result.ok) {
      revalidate(parsed.data.challengeId);
    }
    return toReply(result);
  } catch (error) {
    if (error instanceof ChallengeAlreadySubmitted) {
      return { ok: false, reason: "ALREADY" };
    }
    if (error instanceof DomainError) {
      return { ok: false, reason: "INVALID_INPUT" };
    }
    throw error;
  }
}

export async function submitTriviaAction(input: unknown): Promise<ChallengeSubmitReply> {
  return submit(triviaSchema, input, submitTriviaAs);
}

export async function submitEvidenceAction(input: unknown): Promise<ChallengeSubmitReply> {
  return submit(evidenceSchema, input, submitEvidenceAs);
}

/**
 * Borra del bucket la imagen que el miembro quitó antes de entregar (ADR-122 regla 20). La pantalla
 * ya la sacó de la lista: lo que el comando rechaza queda donde estaba, sin aviso.
 */
export async function discardEvidenceUploadAction(input: unknown): Promise<void> {
  const actor = await requireActorContext("/app/gh-points/retos");
  const parsed = discardSchema.safeParse(input);
  if (!parsed.success) {
    return;
  }
  try {
    await discardEvidenceUploadAs(actor, parsed.data);
  } catch (error) {
    if (error instanceof DomainError) {
      return;
    }
    throw error;
  }
}
