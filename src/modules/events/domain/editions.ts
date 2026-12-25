import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { SelectedFields } from "drizzle-orm/pg-core";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "@/db/client";
import { duplicateError } from "@/db/errors";
import { containsText, filterBy } from "@/db/filters";
import { type Page, type PageRequest, readPage, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext, Executor } from "@/db/tx";
import { t } from "@/shared/copy";
import { bogotaInputToUtc } from "@/shared/lib/dates";
import { LOCAL_INPUT } from "@/shared/lib/dates-pure";
import { groupBy } from "@/shared/lib/group-by";
import { MAX_INPUT_COLLECTION_ITEMS } from "@/shared/lib/input-collections";
import { isSlug } from "@/shared/lib/slug";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { editionCommittee, event, eventEdition } from "../schema";
import { coverAssetIdSchema, PUBLICATION_STATUSES, slugSchema } from "./events";

// Ediciones fechadas de un evento, con lugar, organizadores, portada e inscripción externa (ADR-033).

type EditionRow = typeof eventEdition.$inferSelect;

const localDateTime = z
  .string()
  .trim()
  .regex(LOCAL_INPUT, { message: t("T-298") });

export const editionInputSchema = z
  .object({
    eventId: z.string().trim().min(1),
    slug: slugSchema,
    name: z.string().trim().min(2).max(80),
    description: z.string().max(20_000).default(""),
    startsAt: localDateTime.transform(bogotaInputToUtc),
    endsAt: localDateTime.transform(bogotaInputToUtc).optional(),
    location: z.string().trim().max(200).default(""),
    registrationUrl: z.url().optional(),
    publicationStatus: z.enum(PUBLICATION_STATUSES).default("DRAFT"),
    coverAssetId: coverAssetIdSchema,
    committeeIds: z
      .array(z.string().trim().min(1))
      .max(MAX_INPUT_COLLECTION_ITEMS, { message: t("T-260") })
      .default([]),
  })
  .refine((input) => input.endsAt === undefined || input.endsAt > input.startsAt, {
    path: ["endsAt"],
    message: t("T-298"),
  });

export type EditionInput = z.infer<typeof editionInputSchema>;

export interface EditionListRow extends EditionRow {
  eventName: string;
  eventSlug: string;
  committeeIds: string[];
}

interface EditionListParams extends PageRequest {
  q: string;
  eventId?: string | undefined;
  publicationStatus?: string | undefined;
}

/** Las ediciones con su evento: la base de todas las lecturas. */
function selectEditions<Columns extends SelectedFields>(
  columns: Columns,
  exec: Executor = getDb(),
) {
  return exec
    .select(columns)
    .from(eventEdition)
    .innerJoin(event, eq(event.id, eventEdition.eventId));
}

async function organizersFor(editionIds: string[]): Promise<Map<string, string[]>> {
  if (editionIds.length === 0) {
    return new Map();
  }
  const rows = await getDb()
    .select({ editionId: editionCommittee.editionId, committeeId: editionCommittee.committeeId })
    .from(editionCommittee)
    .where(inArray(editionCommittee.editionId, editionIds));
  return groupBy(
    rows,
    (row) => row.editionId,
    (row) => row.committeeId,
  );
}

const refColumns = {
  id: eventEdition.id,
  eventId: event.id,
  name: eventEdition.name,
  eventName: event.name,
  startsAt: eventEdition.startsAt,
};

const listColumns = {
  ...getTableColumns(eventEdition),
  eventName: event.name,
  eventSlug: event.slug,
};

export async function listEditions(params: EditionListParams): Promise<Page<EditionListRow>> {
  const where = and(
    containsText(params.q, eventEdition.name),
    filterBy(eventEdition.eventId, params.eventId),
    filterBy(eventEdition.publicationStatus, params.publicationStatus),
  );
  const { rows, total } = await readPage(
    params,
    selectEditions(listColumns).where(where).orderBy(desc(eventEdition.startsAt)),
    getDb().$count(eventEdition, where),
  );
  const organizers = await organizersFor(rows.map((row) => row.id));
  return {
    rows: rows.map((row) => ({ ...row, committeeIds: organizers.get(row.id) ?? [] })),
    total,
  };
}

interface CalendarEdition extends EditionRef {
  endsAt: Date | null;
}

/**
 * Las ediciones que tocan un rango (empiezan antes de que termine y terminan después de que empieza),
 * para el Calendario de la Operación (ADR-169). Una edición sin fin cuenta solo el día que empieza.
 */
export async function listEditionsBetween(from: Date, to: Date): Promise<CalendarEdition[]> {
  return selectEditions({ ...refColumns, endsAt: eventEdition.endsAt })
    .where(
      and(
        lt(eventEdition.startsAt, to),
        gte(sql`coalesce(${eventEdition.endsAt}, ${eventEdition.startsAt})`, from),
      ),
    )
    .orderBy(asc(eventEdition.startsAt));
}

interface CommitteeEditionRow {
  id: string;
  name: string;
  eventName: string;
  startsAt: Date;
  publicationStatus: "DRAFT" | "PUBLISHED";
}

/** Las ediciones donde el comité es organizador, de la más reciente a la más vieja (ADR-058). */
export async function listEditionsByCommittee(committeeId: string): Promise<CommitteeEditionRow[]> {
  return getDb()
    .select({
      id: eventEdition.id,
      name: eventEdition.name,
      eventName: event.name,
      startsAt: eventEdition.startsAt,
      publicationStatus: eventEdition.publicationStatus,
    })
    .from(editionCommittee)
    .innerJoin(eventEdition, eq(eventEdition.id, editionCommittee.editionId))
    .innerJoin(event, eq(event.id, eventEdition.eventId))
    .where(eq(editionCommittee.committeeId, committeeId))
    .orderBy(desc(eventEdition.startsAt))
    .limit(12);
}

interface EditionOption {
  id: string;
  label: string;
  startsAt: Date;
}

/** Cómo se nombra una edición: "Evento · Edición". */
export const editionLabel = (edition: { eventName: string; name: string }) =>
  `${edition.eventName} · ${edition.name}`;

/** Ediciones como opciones de un select, de la más reciente a la más vieja. */
export async function listEditionOptions(): Promise<EditionOption[]> {
  const rows = await selectEditions(refColumns).orderBy(desc(eventEdition.startsAt)).limit(200);
  return rows.map((row) => ({
    id: row.id,
    label: editionLabel(row),
    startsAt: row.startsAt,
  }));
}

interface EditionRef {
  id: string;
  eventId: string;
  name: string;
  eventName: string;
  startsAt: Date;
}

/** Nombre y evento de estas ediciones, cuyos ids pueden venir repetidos o nulos (ADR-060). */
export async function listEditionRefs(
  ids: Iterable<string | null>,
  exec: Executor = getDb(),
): Promise<Map<string, EditionRef>> {
  const wanted = uniqueIds(ids);
  if (wanted.length === 0) {
    return new Map();
  }
  const rows = await selectEditions(refColumns, exec).where(inArray(eventEdition.id, wanted));
  return new Map(rows.map((row) => [row.id, row]));
}

/** La edición con el slug de su evento, sea o no un macroevento. */
export async function getEditionRef(id: string, exec: Executor = getDb()) {
  const [row] = await selectEditions({ ...refColumns, eventSlug: event.slug }, exec).where(
    eq(eventEdition.id, id),
  );
  return row ?? null;
}

export async function getEdition(id: string): Promise<EditionListRow | null> {
  const [row] = await selectEditions(listColumns).where(eq(eventEdition.id, id)).limit(1);
  if (!row) {
    return null;
  }
  const organizers = await organizersFor([row.id]);
  return { ...row, committeeIds: organizers.get(row.id) ?? [] };
}

function toValues(input: EditionInput) {
  return {
    eventId: input.eventId,
    slug: input.slug,
    name: input.name,
    description: input.description,
    startsAt: input.startsAt,
    endsAt: input.endsAt ?? null,
    location: input.location,
    registrationUrl: input.registrationUrl ?? null,
    publicationStatus: input.publicationStatus,
    coverAssetId: input.coverAssetId ?? null,
  };
}

async function replaceOrganizers(
  ctx: CommandContext,
  editionId: string,
  committeeIds: string[],
): Promise<void> {
  await ctx.tx.delete(editionCommittee).where(eq(editionCommittee.editionId, editionId));
  const unique = [...new Set(committeeIds)];
  if (unique.length > 0) {
    await ctx.tx
      .insert(editionCommittee)
      .values(unique.map((committeeId) => ({ editionId, committeeId })));
  }
}

export async function createEdition(
  ctx: CommandContext,
  input: EditionInput,
): Promise<{ id: string }> {
  try {
    const row = await writtenRow(
      ctx.tx.insert(eventEdition).values(toValues(input)).returning({ id: eventEdition.id }),
    );
    await replaceOrganizers(ctx, row.id, input.committeeIds);
    await ctx.audit({
      action: "edition.created",
      entityType: "event_edition",
      entityId: row.id,
      after: { ...toValues(input), committeeIds: input.committeeIds },
    });
    return row;
  } catch (error) {
    throw duplicateError(error, "event_edition_event_slug_unique", t("T-367"), "slug");
  }
}

export async function updateEdition(
  ctx: CommandContext,
  id: string,
  input: EditionInput,
): Promise<void> {
  const before = await requireRow(
    ctx.tx.select().from(eventEdition).where(eq(eventEdition.id, id)),
  );
  // El identificador es la URL y el evento es su dueño: ninguno cambia al editar.
  const values = { ...toValues(input), slug: before.slug, eventId: before.eventId };
  await ctx.tx.update(eventEdition).set(values).where(eq(eventEdition.id, id));
  await replaceOrganizers(ctx, id, input.committeeIds);
  await ctx.audit({
    action: "edition.updated",
    entityType: "event_edition",
    entityId: id,
    before,
    after: { ...values, committeeIds: input.committeeIds },
  });
}

/** Lo que el portal muestra de una edición. */
export interface PublicEdition {
  id: string;
  slug: string;
  name: string;
  description: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string;
  registrationUrl: string | null;
  coverAssetId: string | null;
  updatedAt: Date;
  event: { id: string; slug: string; name: string };
  committeeIds: string[];
}

const publicColumns = {
  id: eventEdition.id,
  slug: eventEdition.slug,
  name: eventEdition.name,
  description: eventEdition.description,
  startsAt: eventEdition.startsAt,
  endsAt: eventEdition.endsAt,
  location: eventEdition.location,
  registrationUrl: eventEdition.registrationUrl,
  coverAssetId: eventEdition.coverAssetId,
  updatedAt: eventEdition.updatedAt,
  eventId: event.id,
  eventSlug: event.slug,
  eventName: event.name,
};

const isPublic = and(
  eq(eventEdition.publicationStatus, "PUBLISHED"),
  eq(event.publicationStatus, "PUBLISHED"),
  eq(event.audience, "PUBLIC"),
);

/** La lectura base del portal y de los calendarios; cada uno la ordena y la corta. */
const selectPublic = (where: SQL | undefined) => selectEditions(publicColumns).where(where);

type PublicRow = Awaited<ReturnType<typeof selectPublic>>[number];

async function withOrganizers<T extends PublicRow>(rows: T[]) {
  const organizers = await organizersFor(rows.map((row) => row.id));
  return rows.map(({ eventId, eventSlug, eventName, ...edition }) => ({
    ...edition,
    event: { id: eventId, slug: eventSlug, name: eventName },
    committeeIds: organizers.get(edition.id) ?? [],
  }));
}

/** Ediciones publicadas de un evento, de la más reciente a la más antigua. */
export const listPublishedEditionsOf = cache(async (eventId: string): Promise<PublicEdition[]> => {
  const rows = await selectPublic(and(isPublic, eq(eventEdition.eventId, eventId))).orderBy(
    desc(eventEdition.startsAt),
  );
  return withOrganizers(rows);
});

export const getPublishedEdition = cache(
  async (eventSlug: string, editionSlug: string): Promise<PublicEdition | null> => {
    if (!isSlug(eventSlug) || !isSlug(editionSlug)) return null;
    const rows = await selectPublic(
      and(isPublic, eq(event.slug, eventSlug), eq(eventEdition.slug, editionSlug)),
    ).limit(1);
    const [edition] = await withOrganizers(rows);
    return edition ?? null;
  },
);

/** La próxima edición pública de cada evento publicado (la más cercana que todavía no empezó). */
export const findNextPublicEditions = cache(
  async (now = new Date()): Promise<Map<string, PublicEdition>> => {
    const rows = await selectPublic(and(isPublic, gte(eventEdition.startsAt, now))).orderBy(
      asc(eventEdition.startsAt),
    );
    const editions = await withOrganizers(rows);
    const next = new Map<string, PublicEdition>();
    for (const edition of editions) {
      if (!next.has(edition.event.id)) {
        next.set(edition.event.id, edition);
      }
    }
    return next;
  },
);

/** El próximo encuentro del inicio: la edición pública más cercana en el futuro. */
export const findNextPublicEdition = cache(
  async (now = new Date()): Promise<PublicEdition | null> => {
    const rows = await selectPublic(and(isPublic, gte(eventEdition.startsAt, now)))
      .orderBy(asc(eventEdition.startsAt))
      .limit(1);
    const [edition] = await withOrganizers(rows);
    return edition ?? null;
  },
);

/** Todas las ediciones públicas para el calendario ICS (pasadas y futuras). */
export const listPublicEditionsForIcs = cache(async (): Promise<PublicEdition[]> => {
  const rows = await selectPublic(isPublic).orderBy(asc(eventEdition.startsAt)).limit(500);
  return withOrganizers(rows);
});

export interface MemberEdition extends PublicEdition {
  audience: "PUBLIC" | "MEMBERS";
}

const isForMembers = and(
  eq(eventEdition.publicationStatus, "PUBLISHED"),
  eq(event.publicationStatus, "PUBLISHED"),
  inArray(event.audience, ["PUBLIC", "MEMBERS"]),
);

/** El ICS personal (ADR-038): ediciones publicadas públicas o de miembros. */
export const listMemberEditionsForIcs = cache(async (): Promise<PublicEdition[]> => {
  const rows = await selectPublic(isForMembers).orderBy(asc(eventEdition.startsAt)).limit(500);
  return withOrganizers(rows);
});

/** La agenda de Mi OE: ediciones publicadas (públicas o de miembros) que no han terminado. */
export const findUpcomingEditionsForMembers = cache(
  async (limit = 6, now = new Date()): Promise<MemberEdition[]> => {
    const rows = await selectEditions({ ...publicColumns, audience: event.audience })
      .where(and(isForMembers, or(gte(eventEdition.startsAt, now), gte(eventEdition.endsAt, now))))
      .orderBy(asc(eventEdition.startsAt))
      .limit(limit);
    return withOrganizers(rows);
  },
);

/** La edición anterior del mismo macroevento, la que le pasa su empalme (ADR-197). */
export async function previousEditionOf(editionId: string): Promise<EditionRef | null> {
  const [current] = await getDb()
    .select({ eventId: eventEdition.eventId, startsAt: eventEdition.startsAt })
    .from(eventEdition)
    .where(eq(eventEdition.id, editionId));
  if (!current) return null;
  const [row] = await selectEditions(refColumns)
    .where(
      and(eq(eventEdition.eventId, current.eventId), lt(eventEdition.startsAt, current.startsAt)),
    )
    .orderBy(desc(eventEdition.startsAt))
    .limit(1);
  return row ?? null;
}
