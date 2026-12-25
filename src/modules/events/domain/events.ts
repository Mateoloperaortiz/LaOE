import { and, asc, eq, getTableColumns, ilike, or, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "@/db/client";
import { duplicateError } from "@/db/errors";
import { type Page, type PageRequest, readPage, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext } from "@/db/tx";
import { t } from "@/shared/copy";
import { generatedIdSchema } from "@/shared/lib/record-id";
import { event, eventEdition } from "../schema";

// Eventos permanentes (Días EAFIT, Inventiva, EnFemenino, Subsidios-OE y los que se creen): identidad,
// resumen, descripción en Markdown, portada y orden en el inicio (ADR-033).

type EventRow = typeof event.$inferSelect;

export const PUBLICATION_STATUSES = ["DRAFT", "PUBLISHED"] as const;

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(60)
  .regex(/^[a-z0-9-]+$/);

export const coverAssetIdSchema = z.string().trim().pipe(generatedIdSchema).optional();

export const eventInputSchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(2).max(80),
  summary: z.string().trim().max(300).default(""),
  description: z.string().max(20_000).default(""),
  audience: z.enum(["PUBLIC", "MEMBERS"]).default("PUBLIC"),
  publicationStatus: z.enum(PUBLICATION_STATUSES).default("DRAFT"),
  coverAssetId: coverAssetIdSchema,
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

export type EventInput = z.infer<typeof eventInputSchema>;

export interface EventListRow extends EventRow {
  editionCount: number;
}

interface EventListParams extends PageRequest {
  q: string;
  publicationStatus?: string | undefined;
}

export async function listEvents(params: EventListParams): Promise<Page<EventListRow>> {
  const pattern = `%${params.q}%`;
  // Un filtro que no es del catálogo no filtra.
  const publication = PUBLICATION_STATUSES.find((value) => value === params.publicationStatus);
  const where = and(
    params.q ? or(ilike(event.name, pattern), ilike(event.slug, pattern)) : undefined,
    publication && eq(event.publicationStatus, publication),
  );
  const db = getDb();
  // Dentro de una plantilla sql Drizzle no califica las columnas y el "id" se resolvería contra
  // event_edition: se escriben los identificadores completos.
  const editionCount = sql<number>`(select count(*)::int from ${eventEdition} where ${sql.identifier("event_edition")}.${sql.identifier("event_id")} = ${sql.identifier("event")}.${sql.identifier("id")})`;
  return readPage(
    params,
    db
      .select({
        ...getTableColumns(event),
        editionCount,
      })
      .from(event)
      .where(where)
      .orderBy(asc(event.sortOrder), asc(event.name)),
    db.$count(event, where),
  );
}

export async function getEvent(id: string): Promise<EventListRow | null> {
  const { rows } = await listEvents({ q: "", page: 1, pageSize: 1000 });
  return rows.find((row) => row.id === id) ?? null;
}

/** Nombres para el selector de evento de una edición. */
export async function listAllEvents(): Promise<Array<{ id: string; name: string; slug: string }>> {
  return getDb()
    .select({ id: event.id, name: event.name, slug: event.slug })
    .from(event)
    .orderBy(asc(event.sortOrder), asc(event.name));
}

function toValues(input: EventInput) {
  return {
    slug: input.slug,
    name: input.name,
    summary: input.summary,
    description: input.description,
    audience: input.audience,
    publicationStatus: input.publicationStatus,
    coverAssetId: input.coverAssetId ?? null,
    sortOrder: input.sortOrder,
  };
}

export async function createEvent(ctx: CommandContext, input: EventInput): Promise<{ id: string }> {
  try {
    const row = await writtenRow(
      ctx.tx.insert(event).values(toValues(input)).returning({ id: event.id }),
    );
    await ctx.audit({
      action: "event.created",
      entityType: "event",
      entityId: row.id,
      after: toValues(input),
    });
    return row;
  } catch (error) {
    throw duplicateError(error, "event_slug_unique", t("T-367"), "slug");
  }
}

export async function updateEvent(
  ctx: CommandContext,
  id: string,
  input: EventInput,
): Promise<void> {
  const before = await requireRow(ctx.tx.select().from(event).where(eq(event.id, id)));
  const values = { ...toValues(input), slug: before.slug }; // el identificador es la URL: no cambia
  await ctx.tx.update(event).set(values).where(eq(event.id, id));
  await ctx.audit({
    action: "event.updated",
    entityType: "event",
    entityId: id,
    before,
    after: values,
  });
}

/** Lo que el portal muestra de un evento. */
export interface PublicEvent {
  id: string;
  slug: string;
  name: string;
  summary: string;
  description: string;
  coverAssetId: string | null;
  sortOrder: number;
}

const publicColumns = {
  id: event.id,
  slug: event.slug,
  name: event.name,
  summary: event.summary,
  description: event.description,
  coverAssetId: event.coverAssetId,
  sortOrder: event.sortOrder,
};

const isPublic = and(eq(event.audience, "PUBLIC"), eq(event.publicationStatus, "PUBLISHED"));

export const listPublishedEvents = cache(async (): Promise<PublicEvent[]> => {
  return getDb()
    .select(publicColumns)
    .from(event)
    .where(isPublic)
    .orderBy(asc(event.sortOrder), asc(event.name));
});

export const getPublishedEvent = cache(async (slug: string): Promise<PublicEvent | null> => {
  const [row] = await getDb()
    .select(publicColumns)
    .from(event)
    .where(and(isPublic, eq(event.slug, slug)))
    .limit(1);
  return row ?? null;
});
