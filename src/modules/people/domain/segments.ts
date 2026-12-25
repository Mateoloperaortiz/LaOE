import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { CommandContext } from "@/db/tx";
import { getCurrentTerm } from "@/modules/terms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import {
  committeeMembership,
  committeeRoleAssignment,
  consent,
  membership,
  person,
  personTag,
  segment,
} from "../schema";

// Segmentos: filtros guardados que alimentan exportes y, después, campañas (02-crm.md). El filtro se
// valida con Zod al leer; se evalúa en SQL sobre el término actual.

const stageSchema = z.enum(["PROSPECT", "APPLICANT", "MEMBER", "ALUMNI"]);
const statusSchema = z.enum(["ACTIVE", "ON_LEAVE", "HONORARY", "INACTIVE"]);
const idSchema = z.string().min(1);

export const segmentFilterSchema = z.object({
  stages: z.array(stageSchema).default([]),
  statuses: z.array(statusSchema).default([]),
  entry: z.enum(["ANY", "NEW", "VETERAN"]).default("ANY"),
  committeeIds: z.array(idSchema).default([]),
  roleCodes: z.array(idSchema).default([]),
  tagIds: z.array(idSchema).default([]),
  consent: z.enum(["ANY", "COMMS_YES", "COMMS_NO", "PHOTO_YES", "MEMORIAL_YES"]).default("ANY"),
  program: z.string().trim().max(120).default(""),
});

type SegmentFilter = z.infer<typeof segmentFilterSchema>;

// Solo la entrada nueva tiene cota: una lectura histórica no debe perder su filtro (ADR-146).
const bounded = <Item extends z.ZodType>(item: Item) =>
  z
    .array(item)
    .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
    .default([]);

export const segmentInputSchema = segmentFilterSchema.extend({
  name: z.string().trim().min(2).max(80),
  stages: bounded(stageSchema),
  statuses: bounded(statusSchema),
  committeeIds: bounded(idSchema),
  roleCodes: bounded(idSchema),
  tagIds: bounded(idSchema),
});

export type SegmentInput = z.infer<typeof segmentInputSchema>;

export interface SegmentRow {
  id: string;
  name: string;
  filter: SegmentFilter;
  count: number;
  createdAt: Date;
}

/** Los cargos vivos de la pertenencia (ADR-058); "Miembro" es no tener ninguno. */
function holdsAnyRole(roleCodes: string[]): SQL | undefined {
  const codes = roleCodes.filter((code) => code !== "MIEMBRO");
  const byRole = getDb()
    .select({ one: sql`1` })
    .from(committeeRoleAssignment)
    .where(
      and(
        eq(committeeRoleAssignment.membershipId, committeeMembership.id),
        isNull(committeeRoleAssignment.endedAt),
        inArray(committeeRoleAssignment.roleCode, codes),
      ),
    );
  return or(
    codes.length > 0 ? exists(byRole) : undefined,
    roleCodes.includes("MIEMBRO") ? eq(committeeMembership.roleCode, "MIEMBRO") : undefined,
  );
}

function belongsInTerm({ committeeIds, roleCodes }: SegmentFilter, termId: string): SQL {
  return exists(
    getDb()
      .select({ one: sql`1` })
      .from(committeeMembership)
      .where(
        and(
          eq(committeeMembership.personId, person.id),
          eq(committeeMembership.termId, termId),
          isNull(committeeMembership.leftAt),
          committeeIds.length > 0
            ? inArray(committeeMembership.committeeId, committeeIds)
            : undefined,
          holdsAnyRole(roleCodes),
        ),
      ),
  );
}

function hasAnyTag(tagIds: string[]): SQL {
  return exists(
    getDb()
      .select({ one: sql`1` })
      .from(personTag)
      .where(and(eq(personTag.personId, person.id), inArray(personTag.tagId, tagIds))),
  );
}

const CONSENT_PURPOSES = {
  COMMS_YES: "COMMUNICATIONS",
  COMMS_NO: "COMMUNICATIONS",
  PHOTO_YES: "DIRECTORY_PHOTO",
  MEMORIAL_YES: "MEMORIAL",
} as const;

function matchesConsent(wanted: keyof typeof CONSENT_PURPOSES): SQL {
  const live = getDb()
    .select({ one: sql`1` })
    .from(consent)
    .where(
      and(
        eq(consent.personId, person.id),
        eq(consent.purpose, CONSENT_PURPOSES[wanted]),
        isNull(consent.revokedAt),
      ),
    );
  return wanted === "COMMS_NO" ? notExists(live) : exists(live);
}

/** Ids de las personas que cumplen el filtro (comités y cargos en el término actual). */
export async function findPeopleByFilter(filter: SegmentFilter): Promise<string[]> {
  const current = await getCurrentTerm();
  const conditions: Array<SQL | undefined> = [];
  if (filter.stages.length > 0) {
    conditions.push(inArray(person.stage, filter.stages));
  }
  if (filter.statuses.length > 0) {
    conditions.push(inArray(membership.status, filter.statuses));
  }
  if (filter.entry !== "ANY") {
    const matches = filter.entry === "NEW" ? eq : ne;
    conditions.push(current ? matches(membership.firstTermId, current.id) : sql`false`);
  }
  if (filter.committeeIds.length > 0 || filter.roleCodes.length > 0) {
    if (!current) {
      return [];
    }
    conditions.push(belongsInTerm(filter, current.id));
  }
  if (filter.tagIds.length > 0) {
    conditions.push(hasAnyTag(filter.tagIds));
  }
  if (filter.consent !== "ANY") {
    conditions.push(matchesConsent(filter.consent));
  }
  if (filter.program) {
    conditions.push(ilike(person.program, `%${filter.program}%`));
  }
  const rows = await getDb()
    .select({ id: person.id })
    .from(person)
    .leftJoin(membership, eq(membership.personId, person.id))
    .where(and(...conditions, isNull(person.anonymizedAt)))
    .orderBy(asc(person.fullName));
  return rows.map((row) => row.id);
}

function parseFilter(raw: unknown): SegmentFilter {
  const parsed = segmentFilterSchema.safeParse(raw);
  return parsed.success ? parsed.data : segmentFilterSchema.parse({});
}

async function withCount(row: typeof segment.$inferSelect): Promise<SegmentRow> {
  const filter = parseFilter(row.filter);
  const ids = await findPeopleByFilter(filter);
  return { id: row.id, name: row.name, filter, count: ids.length, createdAt: row.createdAt };
}

export async function listSegments(params: {
  q: string;
  page: number;
  pageSize: number;
}): Promise<{ rows: SegmentRow[]; total: number }> {
  const where = params.q ? ilike(segment.name, `%${params.q}%`) : undefined;
  const db = getDb();
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(segment)
      .where(where)
      .orderBy(desc(segment.createdAt))
      .limit(params.pageSize)
      .offset((params.page - 1) * params.pageSize),
    db.select({ n: count() }).from(segment).where(where),
  ]);
  return { rows: await Promise.all(rows.map(withCount)), total: total?.n ?? 0 };
}

export async function getSegment(id: string): Promise<SegmentRow | null> {
  const [row] = await getDb().select().from(segment).where(eq(segment.id, id)).limit(1);
  return row ? withCount(row) : null;
}

export async function listAllSegments(): Promise<Array<{ id: string; name: string }>> {
  return getDb()
    .select({ id: segment.id, name: segment.name })
    .from(segment)
    .orderBy(asc(segment.name));
}

function split(input: SegmentInput): { name: string; filter: SegmentFilter } {
  const { name, ...filter } = input;
  return { name, filter };
}

export async function createSegment(
  ctx: CommandContext,
  input: SegmentInput,
): Promise<{ id: string }> {
  const { name, filter } = split(input);
  const [row] = await ctx.tx
    .insert(segment)
    .values({ name, filter, createdById: ctx.actor.personId })
    .returning({ id: segment.id });
  if (!row) {
    throw new Error("No se pudo crear el segmento");
  }
  await ctx.audit({
    action: "segment.created",
    entityType: "segment",
    entityId: row.id,
    after: { name, filter },
  });
  return row;
}

export async function updateSegment(
  ctx: CommandContext,
  id: string,
  input: SegmentInput,
): Promise<void> {
  const [before] = await ctx.tx.select().from(segment).where(eq(segment.id, id));
  if (!before) {
    throw new DomainError(t("T-032"));
  }
  const { name, filter } = split(input);
  await ctx.tx.update(segment).set({ name, filter }).where(eq(segment.id, id));
  await ctx.audit({
    action: "segment.updated",
    entityType: "segment",
    entityId: id,
    before: { name: before.name, filter: before.filter },
    after: { name, filter },
  });
}
