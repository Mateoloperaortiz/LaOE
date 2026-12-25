"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext, type CommandActor } from "@/app/_lib/actor";
import { requireActor } from "@/modules/identity";
import {
  ChallengeAlreadySubmitted,
  type ChallengeSubmitReply,
  discardEvidenceUploadAs,
  EVIDENCE_KEY_PATTERN,
  type SubmitResult,
  submitEvidenceAs,
  submitTriviaAs,
} from "@/modules/participation";
import { DomainError } from "@/shared/lib/errors";

// Entregas del miembro (ADR-067): validación zod, sesión propia y respuesta serializable sin filas
// de la base. El requestId hace el replay idempotente.

const idSchema = z.string().regex(/^[a-z0-9]{10,40}$/);

const triviaSchema = z.object({
  challengeId: idSchema,
  requestId: z.string().uuid(),
  answers: z.array(z.number().int().min(0).max(5)).min(1).max(5),
});

const evidenceSchema = z.object({
  challengeId: idSchema,
  requestId: z.string().uuid(),
  text: z.string().max(4_000),
  keys: z.array(z.string().regex(EVIDENCE_KEY_PATTERN)).max(3),
});

const discardSchema = z.object({ key: z.string().regex(EVIDENCE_KEY_PATTERN) });

function toReply(result: SubmitResult): ChallengeSubmitReply {
  if (!result.ok) {
    return { ok: false, reason: result.reason };
  }
  const { status, reason } = result.participation;
  const reply: ChallengeSubmitReply = {
    ok: true,
    status: status === "ANNULLED" ? "PENDING" : status,
    reason,
  };
  if (result.participation.score !== null) {
    reply.score = result.participation.score;
  }
  if (result.participation.answers) {
    reply.total = result.participation.answers.length;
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
  const actor = await requireActor("/app/gh-points/retos");
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "INVALID_INPUT" };
  }
  try {
    const result = await command(await actorContext(actor), parsed.data);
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
  const actor = await requireActor("/app/gh-points/retos");
  const parsed = discardSchema.safeParse(input);
  if (!parsed.success) {
    return;
  }
  try {
    await discardEvidenceUploadAs(await actorContext(actor), parsed.data);
  } catch (error) {
    if (error instanceof DomainError) {
      return;
    }
    throw error;
  }
}
