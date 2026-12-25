import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import { containsText } from "@/db/filters";
import { type Page, type PageRequest, readPage, requireRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import { committeeRole } from "../schema";
import { capabilitySchema, parseCapabilities } from "./capabilities";

// Catálogo editable de cargos dentro del comité, con cargos obligatorios y capacidades por cargo
// (ADR-058).

export interface CommitteeRoleRow {
  id: string;
  code: string;
  label: string;
  isLeadership: boolean;
  /** No puede faltar en ningún comité: General y Financiero. */
  required: boolean;
  /** Capacidades que el cargo habilita sobre su comité (domain/capabilities.ts). */
  capabilities: string[];
  sortOrder: number;
  /** Retirado del catálogo de comités y su reemplazo. */
  retired: boolean;
  replacedByCode: string | null;
}

export const committeeRoleInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(40)
    .regex(/^[A-Z][A-Z0-9_]*$/),
  label: z.string().trim().min(2).max(80),
  isLeadership: z.boolean().default(false),
  required: z.boolean().default(false),
  capabilities: z
    .array(capabilitySchema)
    .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
    .default([])
    .transform(parseCapabilities),
  sortOrder: z.coerce.number().int().min(0).max(999).default(50),
  /** Retirado del catálogo de comités (ADR-060): no se ofrece al nombrar y el roster lo traduce. */
  retired: z.boolean().default(false),
  replacedByCode: z
    .string()
    .trim()
    .toUpperCase()
    .max(40)
    .nullable()
    .default(null)
    .transform((value) => value || null),
});

export type CommitteeRoleInput = z.infer<typeof committeeRoleInputSchema>;

/** El reemplazo de un cargo retirado tiene que existir y ser otro cargo. */
async function assertReplacement(
  ctx: CommandContext,
  code: string,
  replacedByCode: string | null,
): Promise<void> {
  if (!replacedByCode) {
    return;
  }
  const [row] =
    replacedByCode === code
      ? []
      : await ctx.tx
          .select({ code: committeeRole.code })
          .from(committeeRole)
          .where(eq(committeeRole.code, replacedByCode));
  if (!row) {
    throw new DomainError(t("T-2211"), "replacedByCode");
  }
}

export async function listCommitteeRoles(): Promise<CommitteeRoleRow[]> {
  const rows = await getDb()
    .select()
    .from(committeeRole)
    .orderBy(asc(committeeRole.sortOrder), asc(committeeRole.label));
  return rows.map((row) => ({ ...row, id: row.code }));
}

export async function listRoles(
  params: PageRequest & { q: string },
): Promise<Page<CommitteeRoleRow>> {
  const where = containsText(params.q, committeeRole.code, committeeRole.label);
  const db = getDb();
  const { rows, total } = await readPage(
    params,
    db
      .select()
      .from(committeeRole)
      .where(where)
      .orderBy(asc(committeeRole.sortOrder), asc(committeeRole.label)),
    db.$count(committeeRole, where),
  );
  return { rows: rows.map((row) => ({ ...row, id: row.code })), total };
}

export async function getRole(code: string): Promise<CommitteeRoleRow | null> {
  const [row] = await getDb()
    .select()
    .from(committeeRole)
    .where(eq(committeeRole.code, code))
    .limit(1);
  return row ? { ...row, id: row.code } : null;
}

export async function createCommitteeRole(
  ctx: CommandContext,
  input: CommitteeRoleInput,
): Promise<{ id: string }> {
  await assertReplacement(ctx, input.code, input.replacedByCode);
  try {
    await ctx.tx.insert(committeeRole).values(input);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new DomainError(t("T-474"), "code");
    }
    throw error;
  }
  await ctx.audit({
    action: "committee-role.created",
    entityType: "committee_role",
    entityId: input.code,
    after: input,
  });
  return { id: input.code };
}

/** El código no cambia: es la clave de las pertenencias. */
export async function updateCommitteeRole(
  ctx: CommandContext,
  code: string,
  input: CommitteeRoleInput,
): Promise<void> {
  const before = await requireRow(
    ctx.tx.select().from(committeeRole).where(eq(committeeRole.code, code)),
  );
  await assertReplacement(ctx, code, input.replacedByCode);
  const values = {
    label: input.label,
    isLeadership: input.isLeadership,
    required: input.required,
    capabilities: input.capabilities,
    sortOrder: input.sortOrder,
    retired: input.retired,
    replacedByCode: input.replacedByCode,
  };
  await ctx.tx.update(committeeRole).set(values).where(eq(committeeRole.code, code));
  await ctx.audit({
    action: "committee-role.updated",
    entityType: "committee_role",
    entityId: code,
    before,
    after: values,
  });
}
