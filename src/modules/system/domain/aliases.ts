import { desc, eq, ilike } from "drizzle-orm";
import { getDb } from "@/db/client";
import { duplicateError } from "@/db/errors";
import { type Page, type PageRequest, readPage, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { legacyAlias } from "../schema";

// Alias legados (ADR-018, ADR-035): /asamblea/{publicId} y los publicId retirados de GHPOINTS
// siguen resolviendo a la ocasión nueva.

const ALIAS_PATH = /^\/(a|asamblea)\/[0-9a-z]{10}$/;

export type LegacyAliasRow = typeof legacyAlias.$inferSelect;

export async function resolveAlias(path: string): Promise<LegacyAliasRow | null> {
  const [row] = await getDb().select().from(legacyAlias).where(eq(legacyAlias.path, path)).limit(1);
  return row ?? null;
}

export async function createAlias(
  ctx: CommandContext,
  input: { path: string; targetId: string; targetType?: string },
): Promise<{ id: string }> {
  const path = input.path.trim();
  if (!ALIAS_PATH.test(path)) {
    throw new DomainError(t("T-661"), "path");
  }
  try {
    const row = await writtenRow(
      ctx.tx
        .insert(legacyAlias)
        .values({ path, targetId: input.targetId, targetType: input.targetType ?? "OCCASION" })
        .returning({ id: legacyAlias.id }),
    );
    await ctx.audit({
      action: "legacy-alias.created",
      entityType: "legacy_alias",
      entityId: row.id,
      after: { path, targetId: input.targetId },
    });
    return row;
  } catch (error) {
    throw duplicateError(error, "legacy_alias_path_unique", t("T-660"), "path");
  }
}

export async function listAliases(
  params: PageRequest & { q: string },
): Promise<Page<LegacyAliasRow>> {
  const where = params.q ? ilike(legacyAlias.path, `%${params.q}%`) : undefined;
  const db = getDb();
  return readPage(
    params,
    db.select().from(legacyAlias).where(where).orderBy(desc(legacyAlias.createdAt)),
    db.$count(legacyAlias, where),
  );
}

export async function getAlias(id: string): Promise<LegacyAliasRow | null> {
  const [row] = await getDb().select().from(legacyAlias).where(eq(legacyAlias.id, id)).limit(1);
  return row ?? null;
}
