import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type CommandContext, type Executor, runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { badgeUnlocked } from "@/domain-events/participation";
import { getPeopleByIds } from "@/modules/people";
import { requireConfig } from "@/modules/system";
import { findTermContaining } from "@/modules/terms";
import { todayKey } from "@/shared/lib/dates";
import type { BadgeFamily, BoosterKind } from "../gamification-types";
import { achievement, badgeDefinition, boosterItem } from "../schema";
import { type BadgeFact, badgeFactsFor, FACT_FAMILIES, type FactFamily } from "./badge-facts";
import { grantBoosterForAchievement } from "./boosters";

// Colección de insignias (ADR-067): cada familia se sostiene sobre hechos del historial, y el nivel N
// se desbloquea con el hecho número `threshold` y guarda su fecha y su término. `recomputeBadgesFor`
// es el único escritor de las familias con hechos; las ediciones especiales no se recalculan.

export type AchievementRow = typeof achievement.$inferSelect;
export type BadgeRow = typeof badgeDefinition.$inferSelect;

interface BadgeDelta {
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

export async function lockBadges(ctx: CommandContext, personId: string): Promise<void> {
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
export async function insertAchievement(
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

export async function emitUnlocked(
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
function expectedBoosterKind(badge: BadgeRow): BoosterKind | null {
  if (badge.family === "PALABRA_A_PALABRA") {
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
          boosterKind: historical ? null : expectedBoosterKind(definition),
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
    ...row,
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
