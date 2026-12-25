import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { createBoostCampaigns } from "@/modules/participation/domain/boost-campaigns";
import { grantBoosterManually } from "@/modules/participation/domain/boosters";
import { createChallenge, publishChallenge } from "@/modules/participation/domain/challenges";
import { setGamificationEnabledAs } from "@/modules/participation/domain/gamification-launch";
import { boostCampaign, boosterItem, challenge, occasion } from "@/modules/participation/schema";
import { logger } from "@/shared/log";
import { activeMembers, DAY, HOUR } from "./seed-common";

// Datos sintéticos de la gamificación (ADR-067): la activación, un reto publicado por formato
// (trivia, misión con evidencia y presencial sobre una ocasión sintética con puntos), una
// campaña +50 % sobre la trivia y un Impulso para el primer miembro demo. Idempotente por
// publicId, título, nombre de campaña y motivo del booster; nunca corre en producción.

const OCCASION_PUBLIC_ID = "gamdemo001";
const CAMPAIGN_NAME = "Campaña sintética +50 %";
const BOOSTER_REASON = "Semilla sintética de desarrollo";

async function seedOccasion(db: Db, termId: string): Promise<string> {
  const [found] = await db
    .select({ id: occasion.id })
    .from(occasion)
    .where(eq(occasion.publicId, OCCASION_PUBLIC_ID))
    .limit(1);
  if (found) return found.id;
  const now = Date.now();
  const [row] = await db
    .insert(occasion)
    .values({
      publicId: OCCASION_PUBLIC_ID,
      termId,
      kind: "ACTIVITY",
      category: "OTHER",
      title: "Actividad sintética de gamificación",
      description: "Ocasión de prueba para el reto presencial.",
      startsAt: new Date(now + DAY),
      endsAt: new Date(now + DAY + 2 * HOUR),
      checkInOpensAt: new Date(now + DAY - HOUR),
      checkInClosesAt: new Date(now + DAY + 3 * HOUR),
      points: 10,
      status: "OPEN",
    })
    .returning({ id: occasion.id });
  if (!row) throw new Error("seed gamificación: ocasión sin fila");
  return row.id;
}

type ChallengeInput = Parameters<typeof createChallenge>[1];

async function seedChallenge(
  db: Db,
  termId: string,
  input: Omit<ChallengeInput, "audience" | "audienceCommitteeIds">,
): Promise<string> {
  const [existing] = await db
    .select({ id: challenge.id })
    .from(challenge)
    .where(and(eq(challenge.termId, termId), eq(challenge.title, input.title)))
    .limit(1);
  if (existing) return existing.id;
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    const { id } = await createChallenge(
      ctx,
      { ...input, audience: "ALL", audienceCommitteeIds: [] },
      { termId, defaultPassPercent: 80 },
    );
    await publishChallenge(ctx, id);
    return id;
  });
}

const TRIVIA_QUESTIONS = [
  {
    prompt: "¿Qué sigla identifica a la organización?",
    options: ["OE", "GH", "DAE"],
    correctIndex: 0,
  },
  {
    prompt: "¿Qué se gana al participar?",
    options: ["GH Points", "Créditos", "Descuentos"],
    correctIndex: 0,
  },
  {
    prompt: "¿Dónde vive la colección de insignias?",
    options: ["En Mi OE", "En el correo", "En la cartelera"],
    correctIndex: 0,
  },
];

async function seedChallenges(db: Db, termId: string, opensAt: Date, closesAt: Date) {
  const occasionId = await seedOccasion(db, termId);
  const triviaId = await seedChallenge(db, termId, {
    kind: "TRIVIA",
    title: "Trivia sintética de la OE",
    description: "Tres preguntas de prueba sobre la OE.",
    opensAt,
    closesAt,
    basePoints: 5,
    passPercent: 80,
    occasionId: null,
    questions: TRIVIA_QUESTIONS,
  });
  await seedChallenge(db, termId, {
    kind: "EVIDENCE",
    title: "Misión sintética con evidencia",
    description: "Subí una foto de prueba participando en una actividad.",
    opensAt,
    closesAt,
    basePoints: 10,
    passPercent: null,
    occasionId: null,
    questions: [],
  });
  await seedChallenge(db, termId, {
    kind: "PRESENTIAL",
    title: "Reto sintético presencial",
    description: "Hacé check-in en la actividad sintética de gamificación.",
    opensAt,
    closesAt: new Date(closesAt.getTime() + DAY),
    basePoints: 10,
    passPercent: null,
    occasionId,
    questions: [],
  });
  return triviaId;
}

async function seedCampaign(
  db: Db,
  termId: string,
  challengeId: string,
  startsAt: Date,
  endsAt: Date,
) {
  const [existing] = await db
    .select({ id: boostCampaign.id })
    .from(boostCampaign)
    .where(and(eq(boostCampaign.termId, termId), eq(boostCampaign.name, CAMPAIGN_NAME)))
    .limit(1);
  if (existing) return;
  const input = {
    name: CAMPAIGN_NAME,
    percent: 50 as const,
    challengeIds: [challengeId],
    occasionIds: [],
    startsAt,
    endsAt,
  };
  await runCommand(SYSTEM_ACTOR, (ctx) => createBoostCampaigns(ctx, input, { termId }));
}

async function seedBooster(db: Db, termId: string) {
  const [member] = await activeMembers(db).limit(1);
  if (!member) return;
  const [existing] = await db
    .select({ id: boosterItem.id })
    .from(boosterItem)
    .where(
      and(
        eq(boosterItem.personId, member.id),
        eq(boosterItem.termId, termId),
        eq(boosterItem.grantReason, BOOSTER_REASON),
      ),
    )
    .limit(1);
  if (existing) return;
  await runCommand(SYSTEM_ACTOR, (ctx) =>
    grantBoosterManually(ctx, {
      personId: member.id,
      termId,
      kind: "PLUS_50",
      reason: BOOSTER_REASON,
    }),
  );
}

export async function seedGamification(db: Db, termId: string): Promise<void> {
  await setGamificationEnabledAs(SYSTEM_ACTOR, true);
  const now = Date.now();
  const opensAt = new Date(now - HOUR);
  const closesAt = new Date(now + 30 * DAY);
  const triviaId = await seedChallenges(db, termId, opensAt, closesAt);
  await seedCampaign(db, termId, triviaId, opensAt, closesAt);
  await seedBooster(db, termId);
  logger.info({ termId }, "gamificación sintética sembrada");
}
