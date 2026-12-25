import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { CommandContext, Executor } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { groupBy } from "@/shared/lib/group-by";
import type { BadgeFamily, BoosterKind } from "../gamification-types";
import { achievement, badgeDefinition, boosterItem, challenge, occasion } from "../schema";
import { type BadgeFact, badgeFactsFor, FACT_FAMILIES, type FactFamily } from "./badge-facts";
import { type AchievementRow, type BadgeRow, lockBadges } from "./badges";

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

interface CollectionLevel {
  badge: BadgeRow;
  /** El de `achievementByBadge`, vivo o revocado (la UI distingue por `revokedAt`). */
  achievement: AchievementRow | null;
  /** Título del hecho que sostiene el nivel (ocasión, reto o día del Wordle); "" si no hay. */
  origin: string;
}

export interface CollectionFamily {
  family: FactFamily;
  levels: CollectionLevel[];
  progress: { current: number; next: number | null; level: number };
}

interface BadgeCollection {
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

/** El logro que representa a cada insignia: el vivo o, si no hay, el primero de `rows`. */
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
  const featured = held
    .filter((row) => row.achievement.featuredPosition !== null)
    .sort((a, b) => (a.achievement.featuredPosition ?? 0) - (b.achievement.featuredPosition ?? 0));
  // La misma regla está escrita como consulta en `unseenBadgesFor`: si cambia acá, cambia allá. Que
  // las dos respondan lo mismo lo fija `gh-points-view-reads.test.ts`.
  const unseen = await withBoosterKind(
    db,
    held.filter((row) => !row.achievement.historical && row.achievement.seenAt === null),
  );
  const terms = [...new Set(allAchievements.flatMap((row) => row.termId ?? []))];

  return { families, specials, featured, unseen, terms };
}

/** Agrega el tipo de booster que dejó cada logro. */
async function withBoosterKind(
  exec: Executor,
  held: Array<{ achievement: AchievementRow; badge: BadgeRow }>,
): Promise<BadgeCollection["unseen"]> {
  if (held.length === 0) {
    return [];
  }
  const boosters = await exec
    .select({ sourceAchievementId: boosterItem.sourceAchievementId, kind: boosterItem.kind })
    .from(boosterItem)
    .where(
      inArray(
        boosterItem.sourceAchievementId,
        held.map((row) => row.achievement.id),
      ),
    );
  const kinds = new Map(boosters.map((row) => [row.sourceAchievementId, row.kind]));
  return held.map((row) => ({ ...row, boosterKind: kinds.get(row.achievement.id) ?? null }));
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
  return withBoosterKind(db, rows);
}

/** Las insignias destacadas de cada persona del directorio, en el orden de `featuredPosition`. */
export async function listFeaturedBadgesFor(
  personIds: string[],
): Promise<Map<string, Array<{ code: string; name: string; level: number; family: BadgeFamily }>>> {
  if (personIds.length === 0) {
    return new Map();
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
  return groupBy(
    rows,
    (row) => row.personId,
    ({ code, name, level, family }) => ({ code, name, level, family }),
  );
}
