import { and, asc, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Page, type PageRequest, readPage, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { opportunity, organization } from "../schema";

// Oportunidades de los aliados (ADR-186): prácticas, empleos, voluntariados y eventos que una
// organización aliada le ofrece a la OE. ADMIN las publica desde la Operación; Mi OE muestra las
// publicadas que no han cerrado, a miembros, a egresados (ADR-184) o a los dos.

export const OPPORTUNITY_KINDS = ["INTERNSHIP", "JOB", "VOLUNTEER", "EVENT", "OTHER"] as const;
export const OPPORTUNITY_AUDIENCES = ["MEMBERS", "ALUMNI", "BOTH"] as const;

type OpportunityAudience = (typeof OPPORTUNITY_AUDIENCES)[number];

export const opportunityInputSchema = z.object({
  organizationId: z.string().trim().min(1),
  kind: z.enum(OPPORTUNITY_KINDS).default("OTHER"),
  audience: z.enum(OPPORTUNITY_AUDIENCES).default("BOTH"),
  title: z.string().trim().min(3).max(140),
  description: z.string().max(5_000).default(""),
  url: z.url().optional(),
  closesOn: z.iso.date().optional(),
  status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
});

export type OpportunityInput = z.infer<typeof opportunityInputSchema>;

type OpportunityRecord = typeof opportunity.$inferSelect;

export interface OpportunityRow extends OpportunityRecord {
  organizationName: string;
}

function toValues(input: OpportunityInput) {
  return {
    organizationId: input.organizationId,
    kind: input.kind,
    audience: input.audience,
    title: input.title,
    description: input.description,
    url: input.url ?? null,
    closesOn: input.closesOn ?? null,
    status: input.status,
  };
}

async function requireOrganization(ctx: CommandContext, organizationId: string): Promise<void> {
  await requireRow(
    ctx.tx
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, organizationId)),
    t("T-5019"),
    "organizationId",
  );
}

export async function createOpportunity(
  ctx: CommandContext,
  input: OpportunityInput,
): Promise<{ id: string }> {
  await requireOrganization(ctx, input.organizationId);
  const values = toValues(input);
  const row = await writtenRow(
    ctx.tx
      .insert(opportunity)
      .values({ ...values, createdById: ctx.actor.personId })
      .returning({ id: opportunity.id }),
  );
  await ctx.audit({
    action: "opportunity.created",
    entityType: "opportunity",
    entityId: row.id,
    after: values,
  });
  return row;
}

export async function updateOpportunity(
  ctx: CommandContext,
  id: string,
  input: OpportunityInput,
): Promise<void> {
  const before = await requireRow(ctx.tx.select().from(opportunity).where(eq(opportunity.id, id)));
  await requireOrganization(ctx, input.organizationId);
  const values = toValues(input);
  await ctx.tx
    .update(opportunity)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(opportunity.id, id));
  await ctx.audit({
    action: "opportunity.updated",
    entityType: "opportunity",
    entityId: id,
    before,
    after: values,
  });
}

function rowsQuery() {
  return getDb()
    .select({ opportunity, organizationName: organization.name })
    .from(opportunity)
    .innerJoin(organization, eq(organization.id, opportunity.organizationId));
}

function flatten(rows: { opportunity: OpportunityRecord; organizationName: string }[]) {
  return rows.map((row) => ({ ...row.opportunity, organizationName: row.organizationName }));
}

export async function listOpportunities(params: PageRequest): Promise<Page<OpportunityRow>> {
  const { rows, total } = await readPage(
    params,
    rowsQuery().orderBy(desc(opportunity.createdAt), asc(opportunity.id)),
    getDb().$count(opportunity),
  );
  return { rows: flatten(rows), total };
}

export async function getOpportunity(id: string): Promise<OpportunityRow | null> {
  const rows = await rowsQuery().where(eq(opportunity.id, id));
  return flatten(rows)[0] ?? null;
}

/**
 * Lo que ve una persona en Mi OE: publicadas, sin cerrar (la fecha de cierre es hoy o después) y para
 * su público. Primero las que cierran antes; las que no tienen fecha, al final.
 */
export async function listOpenOpportunitiesFor(
  access: "MEMBER" | "ALUMNI",
  today = todayKey(),
): Promise<OpportunityRow[]> {
  const audiences: OpportunityAudience[] =
    access === "ALUMNI" ? ["ALUMNI", "BOTH"] : ["MEMBERS", "BOTH"];
  const rows = await rowsQuery()
    .where(
      and(
        eq(opportunity.status, "PUBLISHED"),
        inArray(opportunity.audience, audiences),
        or(isNull(opportunity.closesOn), gte(opportunity.closesOn, today)),
      ),
    )
    .orderBy(asc(opportunity.closesOn), desc(opportunity.createdAt), asc(opportunity.id));
  return flatten(rows);
}
