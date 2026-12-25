import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireFound, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext, Executor } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { challengePublished, challengeRejected } from "@/domain-events/participation";
import { lockOpenTermPoints } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  CHALLENGE_AUDIENCES,
  CHALLENGE_KINDS,
  CHALLENGE_MAX_BASE_POINTS,
  TRIVIA_MAX_OPTIONS,
  TRIVIA_MAX_QUESTIONS,
} from "../gamification-types";
import { challenge, challengeParticipation, challengeQuestion, occasion } from "../schema";
import { releaseReward } from "./rewards";

// Retos relámpago (ADR-067): el editor del admin escribe borradores; publicar congela formato,
// público, premio, umbral, preguntas y ocasión. Las lecturas del miembro son proyecciones
// explícitas: `correctIndex` nunca sale antes del cierre.

export type ChallengeRow = typeof challenge.$inferSelect;
export type ChallengeQuestionRow = typeof challengeQuestion.$inferSelect;
export type ParticipationRow = typeof challengeParticipation.$inferSelect;

const editorErrors = tList("T-2520");

const questionSchema = z.object({
  prompt: z.string().trim().min(1, editorErrors[8]).max(300),
  options: z
    .array(z.string().trim().min(1, editorErrors[8]).max(120))
    .min(2, editorErrors[3])
    .max(TRIVIA_MAX_OPTIONS, editorErrors[3]),
  correctIndex: z.coerce.number().int().min(0),
});

/** El editor conserva las preguntas de trivia al cambiar de formato: solo una trivia las valida. */
function withoutForeignQuestions(raw: unknown): unknown {
  if (raw && typeof raw === "object" && "kind" in raw && raw.kind !== "TRIVIA") {
    return { ...raw, questions: [] };
  }
  return raw;
}

const optionalId = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.string().trim().min(1).max(80).nullable().default(null),
);

const optionalPercent = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z.coerce.number().int().min(1).max(100).nullable().default(null),
);

export const challengeInputSchema = z.preprocess(
  withoutForeignQuestions,
  z
    .object({
      kind: z.enum(CHALLENGE_KINDS),
      title: z.string().trim().min(1).max(120),
      description: z.string().max(4000).default(""),
      audience: z.enum(CHALLENGE_AUDIENCES).default("ALL"),
      audienceCommitteeIds: z.array(z.string().trim().min(1).max(80)).max(60).default([]),
      opensAt: z.coerce.date(),
      closesAt: z.coerce.date(),
      basePoints: z.coerce
        .number()
        .int()
        .min(0, editorErrors[5])
        .max(CHALLENGE_MAX_BASE_POINTS, editorErrors[5]),
      passPercent: optionalPercent,
      occasionId: optionalId,
      questions: z.array(questionSchema).max(TRIVIA_MAX_QUESTIONS).default([]),
    })
    .superRefine((input, ctx) => {
      if (input.closesAt <= input.opensAt) {
        ctx.addIssue({ code: "custom", path: ["closesAt"], message: editorErrors[0] });
      }
      if (input.audience === "COMMITTEES" && input.audienceCommitteeIds.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["audienceCommitteeIds"],
          message: editorErrors[1],
        });
      }
      if (input.kind === "TRIVIA" && input.questions.length === 0) {
        ctx.addIssue({ code: "custom", path: ["questions"], message: editorErrors[2] });
      }
      for (const [index, question] of input.questions.entries()) {
        if (question.correctIndex >= question.options.length) {
          ctx.addIssue({
            code: "custom",
            path: ["questions", index, "correctIndex"],
            message: editorErrors[3],
          });
        }
      }
      if (input.kind === "PRESENTIAL" && !input.occasionId) {
        ctx.addIssue({ code: "custom", path: ["occasionId"], message: editorErrors[4] });
      }
    }),
);

export type ChallengeInput = z.infer<typeof challengeInputSchema>;

/** Lo que el wrapper resuelve fuera de la transacción: el término de la apertura y el umbral por defecto. */
interface ChallengeWriteContext {
  termId: string;
  defaultPassPercent: number;
}

/** La ocasión vinculada de un reto presencial: del mismo término, viva y con puntos (T-2520[4]). */
async function assertPresentialOccasion(
  exec: Executor,
  occasionId: string,
  termId: string,
): Promise<void> {
  const [row] = await exec
    .select({
      id: occasion.id,
      termId: occasion.termId,
      status: occasion.status,
      points: occasion.points,
    })
    .from(occasion)
    .where(eq(occasion.id, occasionId))
    .limit(1);
  if (!row || row.status === "CANCELLED" || row.points <= 0 || row.termId !== termId) {
    throw new DomainError(editorErrors[4], "occasionId");
  }
}

function toValues(input: ChallengeInput, context: ChallengeWriteContext) {
  return {
    termId: context.termId,
    kind: input.kind,
    title: input.title,
    description: input.description,
    audience: input.audience,
    audienceCommitteeIds: input.audience === "COMMITTEES" ? input.audienceCommitteeIds : [],
    opensAt: input.opensAt,
    closesAt: input.closesAt,
    basePoints: input.basePoints,
    passPercent: input.kind === "TRIVIA" ? (input.passPercent ?? context.defaultPassPercent) : null,
    occasionId: input.kind === "PRESENTIAL" ? input.occasionId : null,
  };
}

async function replaceQuestions(
  ctx: CommandContext,
  challengeId: string,
  input: ChallengeInput,
): Promise<void> {
  await ctx.tx.delete(challengeQuestion).where(eq(challengeQuestion.challengeId, challengeId));
  if (input.kind !== "TRIVIA" || input.questions.length === 0) {
    return;
  }
  await ctx.tx.insert(challengeQuestion).values(
    input.questions.map((question, index) => ({
      challengeId,
      ordinal: index + 1,
      prompt: question.prompt,
      options: question.options,
      correctIndex: question.correctIndex,
    })),
  );
}

export async function createChallenge(
  ctx: CommandContext,
  input: ChallengeInput,
  context: ChallengeWriteContext,
): Promise<{ id: string }> {
  if (input.kind === "PRESENTIAL" && input.occasionId) {
    await assertPresentialOccasion(ctx.tx, input.occasionId, context.termId);
  }
  const created = await writtenRow(
    ctx.tx
      .insert(challenge)
      .values({ ...toValues(input, context), createdById: ctx.actor.personId })
      .returning({ id: challenge.id }),
  );
  await replaceQuestions(ctx, created.id, input);
  await ctx.audit({
    action: "challenge.created",
    entityType: "challenge",
    entityId: created.id,
    after: { title: input.title, kind: input.kind, termId: context.termId },
  });
  return created;
}

async function lockChallenge(ctx: CommandContext, id: string): Promise<ChallengeRow> {
  return requireRow(ctx.tx.select().from(challenge).where(eq(challenge.id, id)).for("update"));
}

/**
 * Edición congelada: en DRAFT se reemplaza todo; publicado o cerrado solo cambian título y
 * descripción. Un reto cancelado ya no se edita.
 */
export async function updateChallenge(
  ctx: CommandContext,
  id: string,
  input: ChallengeInput,
  context: Pick<ChallengeWriteContext, "defaultPassPercent">,
): Promise<void> {
  const row = await lockChallenge(ctx, id);
  if (row.status === "CANCELLED") {
    throw new DomainError(editorErrors[7]);
  }
  if (row.status !== "DRAFT") {
    await ctx.tx
      .update(challenge)
      .set({ title: input.title, description: input.description, updatedAt: new Date() })
      .where(eq(challenge.id, id));
    await ctx.audit({
      action: "challenge.updated",
      entityType: "challenge",
      entityId: id,
      before: { title: row.title, description: row.description },
      after: { title: input.title, description: input.description },
    });
    return;
  }
  if (input.kind === "PRESENTIAL" && input.occasionId) {
    await assertPresentialOccasion(ctx.tx, input.occasionId, row.termId);
  }
  await ctx.tx
    .update(challenge)
    .set({ ...toValues(input, { ...context, termId: row.termId }), updatedAt: new Date() })
    .where(eq(challenge.id, id));
  await replaceQuestions(ctx, id, input);
  await ctx.audit({
    action: "challenge.updated",
    entityType: "challenge",
    entityId: id,
    after: { title: input.title, kind: input.kind },
  });
}

export async function questionsOf(
  exec: Executor,
  challengeId: string,
): Promise<ChallengeQuestionRow[]> {
  return exec
    .select()
    .from(challengeQuestion)
    .where(eq(challengeQuestion.challengeId, challengeId))
    .orderBy(asc(challengeQuestion.ordinal));
}

/** Revalida todo lo que se congela al publicar: ventana vigente, preguntas y ocasión válidas. */
async function assertPublishable(ctx: CommandContext, row: ChallengeRow, now: Date): Promise<void> {
  if (row.closesAt <= now) {
    throw new DomainError(editorErrors[0], "closesAt");
  }
  if (row.kind === "TRIVIA") {
    const questions = await questionsOf(ctx.tx, row.id);
    if (questions.length < 1 || questions.length > TRIVIA_MAX_QUESTIONS) {
      throw new DomainError(editorErrors[2], "questions");
    }
  }
  if (row.kind === "PRESENTIAL") {
    if (!row.occasionId) {
      throw new DomainError(editorErrors[4], "occasionId");
    }
    await assertPresentialOccasion(ctx.tx, row.occasionId, row.termId);
  }
}

export async function publishChallenge(ctx: CommandContext, id: string): Promise<void> {
  const now = new Date();
  const row = await lockChallenge(ctx, id);
  if (row.status !== "DRAFT") {
    throw new DomainError(editorErrors[6]);
  }
  await lockOpenTermPoints(ctx.tx, row.termId);
  await assertPublishable(ctx, row, now);
  await ctx.tx
    .update(challenge)
    .set({
      status: "PUBLISHED",
      publishedAt: now,
      publishedById: ctx.actor.personId,
      updatedAt: now,
    })
    .where(eq(challenge.id, id));
  await ctx.audit({
    action: "challenge.published",
    entityType: "challenge",
    entityId: id,
    before: { status: "DRAFT" },
    after: { status: "PUBLISHED", opensAt: row.opensAt, closesAt: row.closesAt },
  });
  await ctx.emit(
    eventOf(challengePublished, {
      challengeId: row.id,
      termId: row.termId,
      title: row.title,
      kind: row.kind,
      closesAt: row.closesAt.toISOString(),
      audience: row.audience,
      audienceCommitteeIds: row.audienceCommitteeIds,
      basePoints: row.basePoints,
    }),
  );
}

/**
 * Cancelación: libera las reservas pendientes y marca sus entregas REJECTED con el motivo
 * automático T-2581; los premios ya entregados se conservan (se anulan uno a uno).
 */
export async function cancelChallenge(
  ctx: CommandContext,
  id: string,
  reason: string,
): Promise<{ released: number; granted: number }> {
  const now = new Date();
  const row = await lockChallenge(ctx, id);
  if (row.status === "CANCELLED") {
    throw new DomainError(t("T-676", { estado: tList("T-2511")[4] }));
  }
  const cleanReason = requireFound(reason.trim(), t("T-2564"), "reason");
  const pending = await ctx.tx
    .select()
    .from(challengeParticipation)
    .where(
      and(eq(challengeParticipation.challengeId, id), eq(challengeParticipation.status, "PENDING")),
    )
    .for("update");
  const autoReason = t("T-2581", { motivo: cleanReason });
  for (const participation of pending) {
    if (participation.rewardId) {
      await releaseReward(ctx, participation.rewardId, autoReason);
    }
    await ctx.tx
      .update(challengeParticipation)
      .set({
        status: "REJECTED",
        reason: autoReason,
        decidedAt: now,
        decidedById: ctx.actor.personId,
        updatedAt: now,
      })
      .where(eq(challengeParticipation.id, participation.id));
    await ctx.emit(
      eventOf(challengeRejected, {
        participationId: participation.id,
        challengeId: row.id,
        challengeTitle: row.title,
        personId: participation.personId,
        termId: row.termId,
        reason: autoReason,
      }),
    );
  }
  const granted = await countCompleted(ctx.tx, id);
  await ctx.tx
    .update(challenge)
    .set({
      status: "CANCELLED",
      cancelledAt: now,
      cancelReason: cleanReason,
      updatedAt: now,
    })
    .where(eq(challenge.id, id));
  await ctx.audit({
    action: "challenge.cancelled",
    entityType: "challenge",
    entityId: id,
    before: { status: row.status },
    after: { status: "CANCELLED", reason: cleanReason, released: pending.length },
  });
  return { released: pending.length, granted };
}

async function countCompleted(exec: Executor, challengeId: string): Promise<number> {
  return exec.$count(
    challengeParticipation,
    and(
      eq(challengeParticipation.challengeId, challengeId),
      eq(challengeParticipation.status, "COMPLETED"),
    ),
  );
}

/** Si el reto ya entregó premios, cancelarlo exige step-up (la acción lo decide). */
export async function hasGrantedRewards(challengeId: string): Promise<boolean> {
  return (await countCompleted(getDb(), challengeId)) > 0;
}

/** Copia un reto a un borrador nuevo: mismas condiciones y preguntas, sin participaciones. */
export async function duplicateChallenge(ctx: CommandContext, id: string): Promise<{ id: string }> {
  const row = await requireRow(ctx.tx.select().from(challenge).where(eq(challenge.id, id)));
  const questions = await questionsOf(ctx.tx, id);
  const opensAt = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
  const closesAt = new Date(opensAt.getTime() + (row.closesAt.getTime() - row.opensAt.getTime()));
  const created = await writtenRow(
    ctx.tx
      .insert(challenge)
      .values({
        termId: row.termId,
        kind: row.kind,
        status: "DRAFT",
        title: row.title,
        description: row.description,
        audience: row.audience,
        audienceCommitteeIds: row.audienceCommitteeIds,
        opensAt,
        closesAt,
        basePoints: row.basePoints,
        passPercent: row.passPercent,
        occasionId: row.occasionId,
        duplicatedFromId: row.id,
        createdById: ctx.actor.personId,
      })
      .returning({ id: challenge.id }),
  );
  if (questions.length > 0) {
    await ctx.tx.insert(challengeQuestion).values(
      questions.map((question) => ({
        challengeId: created.id,
        ordinal: question.ordinal,
        prompt: question.prompt,
        options: question.options,
        correctIndex: question.correctIndex,
      })),
    );
  }
  await ctx.audit({
    action: "challenge.duplicated",
    entityType: "challenge",
    entityId: created.id,
    after: { duplicatedFromId: row.id, title: row.title },
  });
  return created;
}

/** La fila del reto, sin adornos (para resolver termId antes de abrir la transacción). */
export async function findChallenge(id: string): Promise<ChallengeRow | null> {
  const [row] = await getDb().select().from(challenge).where(eq(challenge.id, id)).limit(1);
  return row ?? null;
}
