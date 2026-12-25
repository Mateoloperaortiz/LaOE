import { createId } from "@paralleldrive/cuid2";
import { and, asc, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type CommandContext, type Executor, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { badgeUnlocked } from "@/domain-events/participation";
import { getPeopleByIds } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { findTermContaining } from "@/modules/terms";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import type { BadgeFamily, BoosterKind } from "../gamification-types";
import {
  achievement,
  badgeDefinition,
  boosterItem,
  challenge,
  challengeParticipation,
  checkIn,
  occasion,
  wordleGame,
} from "../schema";
import { approvedCompleteAttendanceCondition } from "./attendance-query";
import { grantBoosterForAchievement } from "./boosters";
import { isVoluntaryOccasion } from "./gamification-pure";

// Colección de insignias (ADR-067): cada familia se sostiene sobre hechos del historial, y el nivel N
// se desbloquea con el hecho número `threshold` y guarda su fecha y su término. `recomputeBadgesFor`
// es el único escritor de las familias con hechos; las ediciones especiales no se recalculan.

export type AchievementRow = typeof achievement.$inferSelect;
export type BadgeRow = typeof badgeDefinition.$inferSelect;

export interface BadgeFact {
  at: Date;
  termId: string;
  sourceKind: "CHECKIN" | "CHALLENGE" | "WORDLE";
  sourceRef: string;
  label: string;
}

type FactFamily = Exclude<BadgeFamily, "SPECIAL">;

const FACT_FAMILIES: readonly FactFamily[] = [
  "EN_PARCHE",
  "EXPLORADOR",
  "RELAMPAGO",
  "PALABRA_A_PALABRA",
];

async function attendanceFacts(
  personId: string,
  exec: Executor,
): Promise<Pick<Record<FactFamily, BadgeFact[]>, "EN_PARCHE" | "EXPLORADOR">> {
  const attended = await exec
    .select({
      checkInId: checkIn.id,
      at: checkIn.at,
      termId: occasion.termId,
      committeeId: occasion.committeeId,
      kind: occasion.kind,
      category: occasion.category,
      label: occasion.title,
    })
    .from(checkIn)
    .innerJoin(occasion, eq(occasion.id, checkIn.occasionId))
    .where(and(eq(checkIn.personId, personId), approvedCompleteAttendanceCondition()))
    .orderBy(asc(checkIn.at));
  const enParche: BadgeFact[] = [];
  const explorador: BadgeFact[] = [];
  const committeesSeen = new Set<string>();
  for (const row of attended.filter(isVoluntaryOccasion)) {
    const fact: BadgeFact = {
      at: row.at,
      termId: row.termId,
      sourceKind: "CHECKIN",
      sourceRef: row.checkInId,
      label: row.label,
    };
    enParche.push(fact);
    if (row.committeeId && !committeesSeen.has(row.committeeId)) {
      committeesSeen.add(row.committeeId);
      explorador.push(fact);
    }
  }
  return { EN_PARCHE: enParche, EXPLORADOR: explorador };
}

async function challengeFacts(personId: string, exec: Executor): Promise<BadgeFact[]> {
  const rows = await exec
    .select({
      participationId: challengeParticipation.id,
      at: challengeParticipation.decidedAt,
      submittedAt: challengeParticipation.submittedAt,
      termId: challenge.termId,
      label: challenge.title,
    })
    .from(challengeParticipation)
    .innerJoin(challenge, eq(challenge.id, challengeParticipation.challengeId))
    .where(
      and(
        eq(challengeParticipation.personId, personId),
        eq(challengeParticipation.status, "COMPLETED"),
      ),
    )
    .orderBy(asc(challengeParticipation.decidedAt), asc(challengeParticipation.submittedAt));
  return rows.map((row) => ({
    at: row.at ?? row.submittedAt,
    termId: row.termId,
    sourceKind: "CHALLENGE",
    sourceRef: row.participationId,
    label: row.label,
  }));
}

async function wordleFacts(personId: string, exec: Executor): Promise<BadgeFact[]> {
  const rows = await exec
    .select({
      gameId: wordleGame.id,
      at: wordleGame.completedAt,
      termId: wordleGame.termId,
      day: wordleGame.day,
    })
    .from(wordleGame)
    .where(
      and(
        eq(wordleGame.personId, personId),
        eq(wordleGame.status, "WON"),
        isNotNull(wordleGame.completedAt),
      ),
    )
    .orderBy(asc(wordleGame.completedAt));
  return rows.flatMap(({ gameId, at, termId, day }) =>
    at ? [{ at, termId, sourceKind: "WORDLE", sourceRef: gameId, label: day }] : [],
  );
}

/**
 * Los hechos que sostienen cada familia, de todos los términos (las asistencias importadas de
 * GHPOINTS cuentan; las entradas LEGACY del ledger nunca fueron un hecho).
 */
export async function badgeFactsFor(
  personId: string,
  exec: Executor = getDb(),
): Promise<Record<FactFamily, BadgeFact[]>> {
  return {
    ...(await attendanceFacts(personId, exec)),
    RELAMPAGO: await challengeFacts(personId, exec),
    PALABRA_A_PALABRA: await wordleFacts(personId, exec),
  };
}

export interface BadgeDelta {
  unlocked: Array<{
    achievementId: string;
    badgeId: string;
    code: string;
    family: BadgeFamily;
    level: number;
    name: string;
    boosterKind: BoosterKind | null;
  }>;
  revoked: Array<{ achievementId: string; code: string; level: number; boosterUsed: boolean }>;
}

type HeldBadge = AchievementRow & { badge: BadgeRow };

interface PlannedUnlock {
  definition: BadgeRow;
  fact: BadgeFact;
}

/** Calcula qué logros faltan y cuáles sobran comparando hechos con logros vivos. */
function planDelta(
  definitions: BadgeRow[],
  live: HeldBadge[],
  facts: Record<FactFamily, BadgeFact[]>,
): { unlocks: PlannedUnlock[]; revokes: HeldBadge[] } {
  const liveByBadge = new Map(live.map((row) => [row.badgeId, row]));
  const unlocks: PlannedUnlock[] = [];
  const revokes: HeldBadge[] = [];
  for (const definition of definitions) {
    const familyFacts = facts[definition.family as FactFamily];
    const threshold = definition.threshold ?? 0;
    const fact = familyFacts[threshold - 1];
    const current = liveByBadge.get(definition.id);
    if (fact && !current) {
      unlocks.push({ definition, fact });
    } else if (current && familyFacts.length < threshold) {
      revokes.push(current);
    }
  }
  return { unlocks, revokes };
}

async function liveAchievementsFor(personId: string, exec: Executor): Promise<HeldBadge[]> {
  const rows = await exec
    .select({ achievement, badge: badgeDefinition })
    .from(achievement)
    .innerJoin(badgeDefinition, eq(badgeDefinition.id, achievement.badgeId))
    .where(and(eq(achievement.personId, personId), isNull(achievement.revokedAt)));
  return rows.map((row) => ({ ...row.achievement, badge: row.badge }));
}

async function lockBadges(ctx: CommandContext, personId: string): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`badges:${personId}`}, 0))`,
  );
}

function badgeFields(badge: BadgeRow) {
  return {
    badgeId: badge.id,
    code: badge.code,
    family: badge.family,
    level: badge.level,
    name: badge.name,
  };
}

/** El logro nuevo, o null si la persona ya lo tiene vivo (único parcial). */
async function insertAchievement(
  ctx: CommandContext,
  values: typeof achievement.$inferInsert,
): Promise<AchievementRow | null> {
  const [inserted] = await ctx.tx
    .insert(achievement)
    .values(values)
    .onConflictDoNothing({
      target: [achievement.personId, achievement.badgeId],
      where: sql`${achievement.revokedAt} is null`,
    })
    .returning();
  return inserted ?? null;
}

async function emitUnlocked(
  ctx: CommandContext,
  row: AchievementRow,
  badge: BadgeRow,
  boosterKind: BoosterKind | null,
): Promise<void> {
  await ctx.emit(
    eventOf(badgeUnlocked, {
      ...badgeFields(badge),
      achievementId: row.id,
      personId: row.personId,
      termId: row.termId,
      historical: false,
      boosterKind,
    }),
  );
}

/** El booster que daría el nivel, sin otorgarlo; el Wordle no da. */
function expectedBoosterKind(badge: BadgeRow, historical: boolean): BoosterKind | null {
  if (historical || badge.family === "PALABRA_A_PALABRA") {
    return null;
  }
  return badge.level >= 3 ? "PLUS_100" : "PLUS_50";
}

async function unlockBadge(
  ctx: CommandContext,
  personId: string,
  { definition, fact }: PlannedUnlock,
  options: { historical: boolean; boosterTermId: string },
): Promise<BadgeDelta["unlocked"][number] | null> {
  const { historical } = options;
  const inserted = await insertAchievement(ctx, {
    personId,
    badgeId: definition.id,
    unlockedAt: fact.at,
    termId: fact.termId,
    sourceKind: fact.sourceKind,
    sourceRef: fact.sourceRef,
    historical,
  });
  if (!inserted) {
    return null;
  }
  let boosterKind: BoosterKind | null = null;
  if (!historical) {
    if (definition.family !== "PALABRA_A_PALABRA") {
      const booster = await grantBoosterForAchievement(ctx, {
        personId,
        termId: options.boosterTermId,
        achievementId: inserted.id,
        level: definition.level,
      });
      boosterKind = booster?.kind ?? null;
    }
    await emitUnlocked(ctx, inserted, definition, boosterKind);
  }
  await ctx.audit({
    action: "achievement.unlocked",
    entityType: "achievement",
    entityId: inserted.id,
    before: null,
    after: {
      badgeId: definition.id,
      code: definition.code,
      level: definition.level,
      unlockedAt: fact.at.toISOString(),
      termId: fact.termId,
      historical,
      boosterKind,
    },
  });
  return { achievementId: inserted.id, ...badgeFields(definition), boosterKind };
}

/** Revoca el logro y retira su booster si sigue disponible. */
async function revokeBadge(
  ctx: CommandContext,
  { id, badge }: HeldBadge,
  now: Date,
): Promise<BadgeDelta["revoked"][number]> {
  const [booster] = await ctx.tx
    .select()
    .from(boosterItem)
    .where(eq(boosterItem.sourceAchievementId, id))
    .limit(1)
    .for("update");
  const boosterUsed = booster?.status === "CONSUMED";
  await ctx.tx
    .update(achievement)
    .set({ revokedAt: now, revokeReason: "SOURCE_REMOVED", featuredPosition: null })
    .where(eq(achievement.id, id));
  if (booster?.status === "AVAILABLE") {
    await ctx.tx
      .update(boosterItem)
      .set({ status: "REVOKED", revokedAt: now, revokeReason: "ACHIEVEMENT_REVOKED" })
      .where(eq(boosterItem.id, booster.id));
  }
  await ctx.audit({
    action: "achievement.revoked",
    entityType: "achievement",
    entityId: id,
    before: { badgeId: badge.id, code: badge.code, level: badge.level },
    after: { revokedAt: now.toISOString(), reason: "SOURCE_REMOVED", boosterUsed },
  });
  return { achievementId: id, code: badge.code, level: badge.level, boosterUsed };
}

/**
 * Recalcula las familias con hechos y es idempotente. Un booster ya usado no se retira: queda en el
 * delta y en la auditoría para que GH decida el ajuste. Con `historical` no hay booster ni evento
 * (T-2487); con `dryRun` solo informa.
 */
export async function recomputeBadgesFor(
  personId: string,
  options: { historical: boolean; dryRun?: boolean; now?: Date },
): Promise<BadgeDelta> {
  const now = options.now ?? new Date();
  const { historical } = options;
  const allowUnlocks = historical || (await requireConfig("gamification.enabled"));
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    await lockBadges(ctx, personId);
    const definitions = await ctx.tx
      .select()
      .from(badgeDefinition)
      .where(
        and(inArray(badgeDefinition.family, [...FACT_FAMILIES]), eq(badgeDefinition.active, true)),
      )
      .orderBy(asc(badgeDefinition.level));
    const live = await liveAchievementsFor(personId, ctx.tx);
    const facts = await badgeFactsFor(personId, ctx.tx);
    const { unlocks, revokes } = planDelta(definitions, live, facts);
    const allowed = allowUnlocks ? unlocks : [];

    if (options.dryRun) {
      return {
        unlocked: allowed.map(({ definition }) => ({
          achievementId: "",
          ...badgeFields(definition),
          boosterKind: expectedBoosterKind(definition, historical),
        })),
        revoked: revokes.map(({ id, badge }) => ({
          achievementId: id,
          code: badge.code,
          level: badge.level,
          boosterUsed: false,
        })),
      };
    }

    const currentTerm = historical ? null : await findTermContaining(todayKey(now), ctx.tx);
    const delta: BadgeDelta = { unlocked: [], revoked: [] };
    for (const unlock of allowed) {
      const boosterTermId = currentTerm?.id ?? unlock.fact.termId;
      const unlocked = await unlockBadge(ctx, personId, unlock, { historical, boosterTermId });
      if (unlocked) {
        delta.unlocked.push(unlocked);
      }
    }
    for (const held of revokes) {
      delta.revoked.push(await revokeBadge(ctx, held, now));
    }
    return delta;
  });
}

const specialInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).default(""),
  specialChallengeId: z.string().trim().min(1).nullable().default(null),
  specialOccasionId: z.string().trim().min(1).nullable().default(null),
});
export type SpecialBadgeInput = z.infer<typeof specialInput>;

async function approvedAttendees(ctx: CommandContext, occasionId: string): Promise<string[]> {
  const rows = await ctx.tx
    .select({ personId: checkIn.personId })
    .from(checkIn)
    .where(and(eq(checkIn.occasionId, occasionId), approvedCompleteAttendanceCondition()));
  return rows.map((row) => row.personId);
}

/**
 * Una edición especial: se vincula a una ocasión o a un reto, no se recalcula y se otorga a los
 * asistentes aprobados o a quienes lo completen.
 */
export async function createSpecialBadge(
  ctx: CommandContext,
  input: SpecialBadgeInput,
  context: { termId: string },
): Promise<{ id: string }> {
  const parsed = specialInput.parse(input);
  if ((parsed.specialChallengeId === null) === (parsed.specialOccasionId === null)) {
    throw new DomainError(t("T-032"));
  }
  const [row] = await ctx.tx
    .insert(badgeDefinition)
    .values({
      code: `SPECIAL_${createId().toUpperCase()}`,
      family: "SPECIAL",
      level: 1,
      name: parsed.name,
      description: parsed.description,
      specialChallengeId: parsed.specialChallengeId,
      specialOccasionId: parsed.specialOccasionId,
      termId: context.termId,
      createdById: ctx.actor.personId,
    })
    .returning();
  if (!row) {
    throw new DomainError(t("T-032"));
  }
  await ctx.audit({
    action: "badge.created",
    entityType: "badge_definition",
    entityId: row.id,
    before: null,
    after: {
      code: row.code,
      name: row.name,
      specialChallengeId: row.specialChallengeId,
      specialOccasionId: row.specialOccasionId,
      termId: row.termId,
    },
  });
  await awardExistingFacts(ctx, row);
  return { id: row.id };
}

/** Si el objetivo ya produjo sus hechos (ocasión cerrada o reto con completados), otorga de inmediato. */
async function awardExistingFacts(ctx: CommandContext, badge: BadgeRow): Promise<void> {
  if (badge.specialOccasionId) {
    const [linked] = await ctx.tx
      .select()
      .from(occasion)
      .where(eq(occasion.id, badge.specialOccasionId))
      .limit(1);
    if (linked?.status === "CLOSED") {
      await awardSpecialBadge(ctx, badge.id, await approvedAttendees(ctx, linked.id), {
        sourceKind: "OCCASION",
        sourceRef: linked.id,
        at: linked.startsAt,
      });
    }
  } else if (badge.specialChallengeId) {
    const completed = await ctx.tx
      .select({ personId: challengeParticipation.personId })
      .from(challengeParticipation)
      .where(
        and(
          eq(challengeParticipation.challengeId, badge.specialChallengeId),
          eq(challengeParticipation.status, "COMPLETED"),
        ),
      );
    if (completed.length > 0) {
      await awardSpecialBadge(
        ctx,
        badge.id,
        completed.map((item) => item.personId),
        { sourceKind: "CHALLENGE", sourceRef: badge.specialChallengeId, at: new Date() },
      );
    }
  }
}

interface SpecialSource {
  sourceKind: "OCCASION" | "CHALLENGE";
  sourceRef: string;
  at: Date;
}

async function termOfSource(ctx: CommandContext, source: SpecialSource): Promise<string | null> {
  const table = source.sourceKind === "OCCASION" ? occasion : challenge;
  const [linked] = await ctx.tx
    .select({ termId: table.termId })
    .from(table)
    .where(eq(table.id, source.sourceRef))
    .limit(1);
  return linked?.termId ?? null;
}

/**
 * Otorga una edición especial a cada persona, idempotente por el único parcial. Devuelve cuántos
 * logros nuevos escribió.
 */
export async function awardSpecialBadge(
  ctx: CommandContext,
  badgeId: string,
  personIds: string[],
  source: SpecialSource,
): Promise<number> {
  if (!(await requireConfig("gamification.enabled"))) {
    return 0;
  }
  const [badge] = await ctx.tx
    .select()
    .from(badgeDefinition)
    .where(eq(badgeDefinition.id, badgeId))
    .limit(1);
  if (!badge?.active) {
    return 0;
  }
  const termId = badge.termId ?? (await termOfSource(ctx, source));
  let awarded = 0;
  for (const personId of personIds) {
    const inserted = await insertAchievement(ctx, {
      personId,
      badgeId: badge.id,
      unlockedAt: source.at,
      termId,
      sourceKind: source.sourceKind,
      sourceRef: source.sourceRef,
      historical: false,
    });
    if (!inserted) {
      continue;
    }
    awarded += 1;
    const booster = termId
      ? await grantBoosterForAchievement(ctx, {
          personId,
          termId,
          achievementId: inserted.id,
          level: badge.level,
        })
      : null;
    const boosterKind = booster?.kind ?? null;
    await emitUnlocked(ctx, inserted, badge, boosterKind);
    await ctx.audit({
      action: "achievement.unlocked",
      entityType: "achievement",
      entityId: inserted.id,
      before: null,
      after: {
        badgeId: badge.id,
        code: badge.code,
        level: badge.level,
        sourceKind: source.sourceKind,
        sourceRef: source.sourceRef,
        boosterKind,
      },
    });
  }
  return awarded;
}

function activeSpecials(ctx: CommandContext, target: SQL): Promise<BadgeRow[]> {
  return ctx.tx
    .select()
    .from(badgeDefinition)
    .where(and(eq(badgeDefinition.family, "SPECIAL"), target, eq(badgeDefinition.active, true)));
}

/** Ediciones especiales de una ocasión que acaba de cerrar: una por asistente aprobado. */
export async function awardSpecialBadgesForOccasion(occasionId: string): Promise<number> {
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    const specials = await activeSpecials(ctx, eq(badgeDefinition.specialOccasionId, occasionId));
    if (specials.length === 0) {
      return 0;
    }
    const [linked] = await ctx.tx
      .select()
      .from(occasion)
      .where(eq(occasion.id, occasionId))
      .limit(1);
    if (!linked) {
      return 0;
    }
    const attendees = await approvedAttendees(ctx, occasionId);
    const source: SpecialSource = {
      sourceKind: "OCCASION",
      sourceRef: occasionId,
      at: linked.startsAt,
    };
    let awarded = 0;
    for (const badge of specials) {
      awarded += await awardSpecialBadge(ctx, badge.id, attendees, source);
    }
    return awarded;
  });
}

/** Ediciones especiales de un reto que la persona acaba de completar. */
export async function awardSpecialBadgesForChallenge(
  challengeId: string,
  personId: string,
): Promise<number> {
  return runCommand(SYSTEM_ACTOR, async (ctx) => {
    const specials = await activeSpecials(ctx, eq(badgeDefinition.specialChallengeId, challengeId));
    let awarded = 0;
    for (const badge of specials) {
      awarded += await awardSpecialBadge(ctx, badge.id, [personId], {
        sourceKind: "CHALLENGE",
        sourceRef: challengeId,
        at: new Date(),
      });
    }
    return awarded;
  });
}

const FEATURED_POSITIONS = [1, 2, 3];

/**
 * Destacar un logro propio en el directorio: ocupa la menor posición libre de 1 a 3; con las tres
 * ocupadas el dominio responde T-2493 y la UI lo muestra.
 */
export async function setFeatured(
  ctx: CommandContext,
  input: { personId: string; achievementId: string; featured: boolean },
): Promise<void> {
  await lockBadges(ctx, input.personId);
  const [row] = await ctx.tx
    .select()
    .from(achievement)
    .where(eq(achievement.id, input.achievementId))
    .for("update")
    .limit(1);
  if (!row || row.personId !== input.personId || row.revokedAt !== null) {
    throw new DomainError(t("T-032"));
  }
  if (input.featured === (row.featuredPosition !== null)) return;
  let position: number | null = null;
  if (input.featured) {
    const taken = await ctx.tx
      .select({ featuredPosition: achievement.featuredPosition })
      .from(achievement)
      .where(
        and(
          eq(achievement.personId, input.personId),
          isNull(achievement.revokedAt),
          isNotNull(achievement.featuredPosition),
        ),
      )
      .for("update");
    const used = new Set(taken.map((item) => item.featuredPosition));
    position = FEATURED_POSITIONS.find((candidate) => !used.has(candidate)) ?? null;
    if (position === null) {
      throw new DomainError(t("T-2493"));
    }
  }
  await ctx.tx
    .update(achievement)
    .set({ featuredPosition: position })
    .where(eq(achievement.id, row.id));
  await ctx.audit({
    action: "achievement.featured",
    entityType: "achievement",
    entityId: row.id,
    before: { featuredPosition: row.featuredPosition },
    after: { featuredPosition: position },
  });
}

/** Al anonimizar se sueltan las destacadas (ADR-030); los logros quedan como historia anónima. */
export async function clearFeaturedBadges(personId: string): Promise<number> {
  const rows = await getDb()
    .update(achievement)
    .set({ featuredPosition: null })
    .where(and(eq(achievement.personId, personId), isNotNull(achievement.featuredPosition)))
    .returning({ id: achievement.id });
  return rows.length;
}

/** Marca como vistas las insignias del diálogo de desbloqueo (una sola exhibición por logro). */
export async function markSeen(
  ctx: CommandContext,
  personId: string,
  achievementIds: string[],
): Promise<void> {
  if (achievementIds.length === 0) {
    return;
  }
  await ctx.tx
    .update(achievement)
    .set({ seenAt: new Date() })
    .where(
      and(
        eq(achievement.personId, personId),
        inArray(achievement.id, achievementIds),
        isNull(achievement.seenAt),
      ),
    );
}

export interface CollectionLevel {
  badge: BadgeRow;
  /** El logro más reciente del nivel: vivo o revocado (la UI distingue por `revokedAt`). */
  achievement: AchievementRow | null;
  /** Título del hecho que sostiene el nivel (ocasión, reto o día del Wordle); "" si no hay. */
  origin: string;
}

export interface CollectionFamily {
  family: FactFamily;
  levels: CollectionLevel[];
  progress: { current: number; next: number | null; level: number };
}

export interface BadgeCollection {
  families: CollectionFamily[];
  specials: Array<{ badge: BadgeRow; achievement: AchievementRow; origin: string }>;
  featured: Array<{ achievement: AchievementRow; badge: BadgeRow }>;
  unseen: Array<{
    achievement: AchievementRow;
    badge: BadgeRow;
    boosterKind: BoosterKind | null;
  }>;
  /** Términos con logros de la persona, para el filtro por semestre. */
  terms: string[];
}

/** El logro que representa a cada insignia: el vivo o, si no hay, el primero que se revocó. */
function achievementByBadge(rows: AchievementRow[]): Map<string, AchievementRow> {
  const byBadge = new Map<string, AchievementRow>();
  for (const row of rows) {
    const previous = byBadge.get(row.badgeId);
    if (!previous || (previous.revokedAt !== null && row.revokedAt === null)) {
      byBadge.set(row.badgeId, row);
    }
  }
  return byBadge;
}

/** `definitions` llega ordenada por nivel. */
function familyCollection(
  family: FactFamily,
  definitions: BadgeRow[],
  facts: BadgeFact[],
  levelOf: (badge: BadgeRow) => CollectionLevel,
): CollectionFamily {
  const levels = definitions.filter((row) => row.family === family);
  const unlocked = levels.filter((row) => facts.length >= (row.threshold ?? 0)).length;
  return {
    family,
    levels: levels.map(levelOf),
    progress: { current: facts.length, next: levels[unlocked]?.threshold ?? null, level: unlocked },
  };
}

/**
 * Agrega el título de la ocasión o el reto, en un viaje por tabla y no en uno por insignia. La
 * ocasión manda si la especial nombra los dos.
 */
async function withOrigin(
  exec: Executor,
  held: Array<{ badge: BadgeRow; achievement: AchievementRow }>,
): Promise<BadgeCollection["specials"]> {
  const occasionIds = held.flatMap(({ badge }) => badge.specialOccasionId ?? []);
  const challengeIds = held.flatMap(({ badge }) =>
    badge.specialOccasionId ? [] : (badge.specialChallengeId ?? []),
  );
  const [occasionRows, challengeRows] = await Promise.all([
    occasionIds.length
      ? exec
          .select({ id: occasion.id, title: occasion.title })
          .from(occasion)
          .where(inArray(occasion.id, occasionIds))
      : [],
    challengeIds.length
      ? exec
          .select({ id: challenge.id, title: challenge.title })
          .from(challenge)
          .where(inArray(challenge.id, challengeIds))
      : [],
  ]);
  const titles = new Map([...occasionRows, ...challengeRows].map((row) => [row.id, row.title]));
  return held.map((item) => ({
    ...item,
    origin: titles.get(item.badge.specialOccasionId ?? item.badge.specialChallengeId ?? "") ?? "",
  }));
}

/**
 * La colección del miembro. El filtro por semestre solo limita los logros mostrados: el progreso
 * cuenta el historial completo.
 */
export async function collectionFor(
  personId: string,
  options: { termId?: string | null } = {},
): Promise<BadgeCollection> {
  const db = getDb();
  const [definitions, allAchievements, facts] = await Promise.all([
    db
      .select()
      .from(badgeDefinition)
      .where(eq(badgeDefinition.active, true))
      .orderBy(asc(badgeDefinition.family), asc(badgeDefinition.level)),
    db
      .select()
      .from(achievement)
      .where(eq(achievement.personId, personId))
      .orderBy(asc(achievement.unlockedAt)),
    badgeFactsFor(personId, db),
  ]);

  const byBadge = achievementByBadge(allAchievements);
  const inTerm = (row: AchievementRow) => !options.termId || row.termId === options.termId;
  const labels = new Map(
    FACT_FAMILIES.flatMap((family) => facts[family].map((fact) => [fact.sourceRef, fact.label])),
  );
  const levelOf = (badge: BadgeRow): CollectionLevel => {
    const row = byBadge.get(badge.id);
    return {
      badge,
      achievement: row && inTerm(row) ? row : null,
      origin: labels.get(row?.sourceRef ?? "") ?? "",
    };
  };
  const families = FACT_FAMILIES.map((family) =>
    familyCollection(family, definitions, facts[family], levelOf),
  );

  const specials = await withOrigin(
    db,
    definitions.flatMap((badge) => {
      const row = byBadge.get(badge.id);
      return badge.family === "SPECIAL" && row?.revokedAt === null && inTerm(row)
        ? [{ badge, achievement: row }]
        : [];
    }),
  );

  const badgeById = new Map(definitions.map((row) => [row.id, row]));
  const held = allAchievements.flatMap((row) => {
    const badge = badgeById.get(row.badgeId);
    return badge && row.revokedAt === null ? [{ achievement: row, badge }] : [];
  });
  const boosterByAchievement = await boosterKindsOf(
    db,
    held.map((row) => row.achievement.id),
  );
  const featured = held
    .filter((row) => row.achievement.featuredPosition !== null)
    .sort((a, b) => (a.achievement.featuredPosition ?? 0) - (b.achievement.featuredPosition ?? 0));
  // La misma regla está escrita como consulta en `unseenBadgesFor`: si cambia acá, cambia allá. Que
  // las dos respondan lo mismo lo fija `gh-points-view-reads.test.ts`.
  const unseen = held
    .filter((row) => !row.achievement.historical && row.achievement.seenAt === null)
    .map((row) => ({
      ...row,
      boosterKind: boosterByAchievement.get(row.achievement.id) ?? null,
    }));
  const terms = [...new Set(allAchievements.flatMap((row) => row.termId ?? []))];

  return { families, specials, featured, unseen, terms };
}

/** El tipo de booster que dejó cada logro, por id del logro. */
async function boosterKindsOf(
  exec: Executor,
  achievementIds: string[],
): Promise<Map<string, BoosterKind>> {
  if (achievementIds.length === 0) {
    return new Map();
  }
  const rows = await exec
    .select({ sourceAchievementId: boosterItem.sourceAchievementId, kind: boosterItem.kind })
    .from(boosterItem)
    .where(inArray(boosterItem.sourceAchievementId, achievementIds));
  return new Map(
    rows.flatMap((row) => (row.sourceAchievementId ? [[row.sourceAchievementId, row.kind]] : [])),
  );
}

/** Lo mismo que `collectionFor(personId).unseen`, sin armar la colección ni leer la historia. */
export async function unseenBadgesFor(personId: string): Promise<BadgeCollection["unseen"]> {
  const db = getDb();
  const rows = await db
    .select({ achievement, badge: badgeDefinition })
    .from(achievement)
    .innerJoin(badgeDefinition, eq(badgeDefinition.id, achievement.badgeId))
    .where(
      and(
        eq(achievement.personId, personId),
        isNull(achievement.revokedAt),
        eq(achievement.historical, false),
        isNull(achievement.seenAt),
        eq(badgeDefinition.active, true),
      ),
    )
    .orderBy(asc(achievement.unlockedAt));
  const boosterByAchievement = await boosterKindsOf(
    db,
    rows.map((row) => row.achievement.id),
  );
  return rows.map((row) => ({
    ...row,
    boosterKind: boosterByAchievement.get(row.achievement.id) ?? null,
  }));
}

/** Las insignias destacadas de cada persona del directorio, en el orden de `featuredPosition`. */
export async function listFeaturedBadgesFor(
  personIds: string[],
): Promise<Map<string, Array<{ code: string; name: string; level: number; family: BadgeFamily }>>> {
  const result = new Map<
    string,
    Array<{ code: string; name: string; level: number; family: BadgeFamily }>
  >();
  if (personIds.length === 0) {
    return result;
  }
  const rows = await getDb()
    .select({
      personId: achievement.personId,
      featuredPosition: achievement.featuredPosition,
      code: badgeDefinition.code,
      name: badgeDefinition.name,
      level: badgeDefinition.level,
      family: badgeDefinition.family,
    })
    .from(achievement)
    .innerJoin(badgeDefinition, eq(badgeDefinition.id, achievement.badgeId))
    .where(
      and(
        inArray(achievement.personId, personIds),
        isNull(achievement.revokedAt),
        isNotNull(achievement.featuredPosition),
      ),
    )
    .orderBy(asc(achievement.featuredPosition));
  for (const row of rows) {
    const list = result.get(row.personId) ?? [];
    list.push({ code: row.code, name: row.name, level: row.level, family: row.family });
    result.set(row.personId, list);
  }
  return result;
}

/** Catálogo completo para GH con la cuenta de desbloqueos vivos por insignia. */
export async function listBadgeCatalogAdmin(): Promise<Array<BadgeRow & { unlocks: number }>> {
  const rows = await getDb()
    .select({
      badge: badgeDefinition,
      unlocks: sql<number>`count(${achievement.id}) filter (where ${achievement.revokedAt} is null)`,
    })
    .from(badgeDefinition)
    .leftJoin(achievement, eq(achievement.badgeId, badgeDefinition.id))
    .groupBy(badgeDefinition.id)
    .orderBy(asc(badgeDefinition.family), asc(badgeDefinition.level), asc(badgeDefinition.name));
  return rows.map((row) => ({ ...row.badge, unlocks: Number(row.unlocks) }));
}

/**
 * Logros revocados cuyo booster ya se había consumido (T-2549): GH revisa si hace falta un ajuste
 * manual porque el beneficio del logro ya se gastó.
 */
export async function listRevokedWithUsedBooster(termId?: string): Promise<
  Array<{
    achievement: AchievementRow;
    badge: BadgeRow;
    personId: string;
    personName: string;
  }>
> {
  const conditions = [isNotNull(achievement.revokedAt), eq(boosterItem.status, "CONSUMED")];
  if (termId) {
    conditions.push(eq(achievement.termId, termId));
  }
  const rows = await getDb()
    .select({ achievement, badge: badgeDefinition })
    .from(achievement)
    .innerJoin(badgeDefinition, eq(badgeDefinition.id, achievement.badgeId))
    .innerJoin(boosterItem, eq(boosterItem.sourceAchievementId, achievement.id))
    .where(and(...conditions))
    .orderBy(desc(achievement.revokedAt));
  const people = await getPeopleByIds(rows.map((row) => row.achievement.personId));
  return rows.map((row) => ({
    achievement: row.achievement,
    badge: row.badge,
    personId: row.achievement.personId,
    personName: people.get(row.achievement.personId)?.fullName ?? "",
  }));
}

/** Todos los logros de la persona con su insignia (mis-datos, G-T6). */
export async function listAchievementsForPerson(
  personId: string,
): Promise<Array<AchievementRow & { badge: BadgeRow }>> {
  const rows = await getDb()
    .select({ achievement, badge: badgeDefinition })
    .from(achievement)
    .innerJoin(badgeDefinition, eq(badgeDefinition.id, achievement.badgeId))
    .where(eq(achievement.personId, personId))
    .orderBy(desc(achievement.unlockedAt));
  return rows.map((row) => ({ ...row.achievement, badge: row.badge }));
}
