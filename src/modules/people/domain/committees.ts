import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "@/db/client";
import { publicationStatus } from "@/db/enums";
import { duplicateError } from "@/db/errors";
import { containsText, resembles } from "@/db/filters";
import { type Page, type PageRequest, readPage, requireRow, writtenRow } from "@/db/rows";
import type { CommandContext, Executor } from "@/db/tx";
import { t } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { uniqueIds } from "@/shared/lib/unique-ids";
import { committee, committeeMembership, committeeStatus } from "../schema";
import { committeeLifecycleError } from "./committee-lifecycle-pure";

// Comités: ficha editorial con logo, presentación y contacto (03-modelo-de-datos.md).

export type CommitteeRow = typeof committee.$inferSelect;
export type CommitteeStatus = CommitteeRow["status"];

const COMMITTEE_STATUSES = committeeStatus.enumValues;
const PUBLICATION_STATUSES = publicationStatus.enumValues;

export const committeeInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(80),
  status: z.enum(COMMITTEE_STATUSES).default("ACTIVE"),
  /** Periodo de prueba de un comité creado o reactivado (Regl. art. 25; ADR-060). */
  trialStartsOn: z.union([z.literal(""), z.iso.date()]).default(""),
  trialEndsOn: z.union([z.literal(""), z.iso.date()]).default(""),
  /** Cuándo la junta lo desactivó (Regl. art. 26). */
  deactivatedOn: z.union([z.literal(""), z.iso.date()]).default(""),
  lifecycleReason: z.string().trim().max(500).default(""),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  logoKey: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  presentation: z.string().trim().max(5_000).optional(),
  contactUrl: z.url().optional(),
  publicationStatus: z.enum(PUBLICATION_STATUSES).default("DRAFT"),
});

/** Descarta antes de ir a la base lo que no puede ser el slug de un comité. */
export const isCommitteeSlug = (value: string) => /^[a-z0-9-]{2,40}$/.test(value);

/** Lo que reciben los comandos: los valores por defecto (estado, publicación, fechas) los aplica `toValues`. */
export type CommitteeInput = z.input<typeof committeeInputSchema>;

interface CommitteeListParams extends PageRequest {
  q: string;
  status?: string | undefined;
  publicationStatus?: string | undefined;
}

export async function listCommittees(params: CommitteeListParams): Promise<Page<CommitteeRow>> {
  // Un filtro que no es del catálogo no filtra.
  const status = COMMITTEE_STATUSES.find((value) => value === params.status);
  const publication = PUBLICATION_STATUSES.find((value) => value === params.publicationStatus);
  const where = and(
    containsText(params.q, committee.name, committee.slug),
    status && eq(committee.status, status),
    publication && eq(committee.publicationStatus, publication),
  );
  const db = getDb();
  return readPage(
    params,
    db.select().from(committee).where(where).orderBy(asc(committee.name)),
    db.$count(committee, where),
  );
}

export async function getCommittee(id: string): Promise<CommitteeRow | null> {
  const [row] = await getDb().select().from(committee).where(eq(committee.id, id)).limit(1);
  return row ?? null;
}

type CommitteeOption = Pick<CommitteeRow, "id" | "slug" | "name" | "status" | "trialEndsOn">;

const optionColumns = {
  id: committee.id,
  slug: committee.slug,
  name: committee.name,
  status: committee.status,
  trialEndsOn: committee.trialEndsOn,
};

export async function listAllCommittees(exec: Executor = getDb()): Promise<CommitteeOption[]> {
  return exec.select(optionColumns).from(committee).orderBy(asc(committee.name));
}

/** Los estados que siguen recibiendo gente (ADR-073). */
export const LIVE_COMMITTEE_STATUSES = ["ACTIVE", "ON_TRIAL"] as const;

/** Las pertenencias vivas de un término: quien ya salió del comité no cuenta. */
export const liveCommitteeMembershipIn = (termId: string) =>
  and(eq(committeeMembership.termId, termId), isNull(committeeMembership.leftAt));

/**
 * Comités que se pueden elegir: los vivos más los ids que el registro que se está editando ya
 * tiene, para que un valor guardado en un comité desactivado no se pierda al guardar.
 */
export async function listCommitteesForSelection(
  includeIds: ReadonlyArray<string> = [],
): Promise<CommitteeOption[]> {
  const ids = [...new Set(includeIds)];
  return getDb()
    .select(optionColumns)
    .from(committee)
    .where(
      ids.length > 0
        ? or(inArray(committee.status, LIVE_COMMITTEE_STATUSES), inArray(committee.id, ids))
        : inArray(committee.status, LIVE_COMMITTEE_STATUSES),
    )
    .orderBy(asc(committee.name));
}

/** Ids de los comités vivos, para los cálculos que no pueden leer la tabla de `people`. */
export async function listLiveCommitteeIds(): Promise<Set<string>> {
  const rows = await getDb()
    .select({ id: committee.id })
    .from(committee)
    .where(inArray(committee.status, LIVE_COMMITTEE_STATUSES));
  return new Set(rows.map((row) => row.id));
}

/** Búsqueda por similitud (pg_trgm) para la paleta ⌘K. */
export async function searchCommittees(
  q: string,
  limit = 6,
): Promise<Array<{ id: string; slug: string; name: string }>> {
  return getDb()
    .select({ id: committee.id, slug: committee.slug, name: committee.name })
    .from(committee)
    .where(or(resembles(committee.name, q), containsText(q, committee.slug)))
    .orderBy(
      sql`greatest(similarity(${committee.name}, ${q}), similarity(${committee.slug}, ${q})) desc`,
    )
    .limit(limit);
}

/** Ficha editorial pública: logo, presentación y contacto; el roster nunca sale (ADR-014). */
export interface PublicCommittee {
  id: string;
  slug: string;
  name: string;
  logoKey: string | null;
  presentation: string | null;
  contactUrl: string | null;
}

/** Sale en la página pública: un dato solo interno no va acá, se suma en `directory.ts`. */
export const publicCommitteeColumns = {
  id: committee.id,
  slug: committee.slug,
  name: committee.name,
  logoKey: committee.logoKey,
  presentation: committee.presentation,
  contactUrl: committee.contactUrl,
};

const isPublic = and(
  inArray(committee.status, LIVE_COMMITTEE_STATUSES),
  eq(committee.publicationStatus, "PUBLISHED"),
);

export const listPublishedCommittees = cache(
  async (): Promise<PublicCommittee[]> =>
    getDb()
      .select(publicCommitteeColumns)
      .from(committee)
      .where(isPublic)
      .orderBy(asc(committee.name)),
);

/** Un comité para nombrarlo en otra pantalla, con su logo; solo los publicados enlazan a su ficha. */
export interface CommitteeRef {
  id: string;
  slug: string;
  name: string;
  logoKey: string | null;
  isPublished: boolean;
  /** Sigue recibiendo gente; un desactivado se nombra, pero no se elige. */
  live: boolean;
}

export const committeeRefColumns = {
  id: committee.id,
  slug: committee.slug,
  name: committee.name,
  logoKey: committee.logoKey,
  status: committee.status,
  publicationStatus: committee.publicationStatus,
};

export function toCommitteeRef(
  row: Pick<CommitteeRow, keyof typeof committeeRefColumns>,
): CommitteeRef {
  const live = row.status !== "INACTIVE";
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    logoKey: row.logoKey,
    isPublished: live && row.publicationStatus === "PUBLISHED",
    live,
  };
}

/** Los comités de estos ids, que pueden venir repetidos o nulos. */
export const listCommitteesByIds = cache(
  async (ids: ReadonlyArray<string | null>): Promise<CommitteeRef[]> => {
    const wanted = uniqueIds(ids);
    if (wanted.length === 0) {
      return [];
    }
    const rows = await getDb()
      .select(committeeRefColumns)
      .from(committee)
      .where(inArray(committee.id, wanted))
      .orderBy(asc(committee.name));
    return rows.map(toCommitteeRef);
  },
);

export const getPublishedCommittee = cache(
  async (slug: string): Promise<PublicCommittee | null> => {
    const [row] = await getDb()
      .select(publicCommitteeColumns)
      .from(committee)
      .where(and(isPublic, eq(committee.slug, slug)))
      .limit(1);
    return row ?? null;
  },
);

function toValues(raw: CommitteeInput) {
  const input = committeeInputSchema.parse(raw);
  return {
    slug: input.slug,
    name: input.name,
    status: input.status,
    color: input.color ?? null,
    logoKey: input.logoKey ?? null,
    presentation: input.presentation ?? null,
    contactUrl: input.contactUrl ?? null,
    publicationStatus: input.publicationStatus,
    trialStartsOn: input.trialStartsOn || null,
    trialEndsOn: input.trialEndsOn || null,
    deactivatedOn: input.deactivatedOn || null,
  };
}

function assertLifecycle(
  next: ReturnType<typeof toValues>,
  previous: CommitteeRow | null,
  reason = "",
): void {
  const error = committeeLifecycleError(next, previous, reason, todayKey());
  if (error) {
    throw new DomainError(t(error));
  }
}

export async function createCommittee(
  ctx: CommandContext,
  input: CommitteeInput,
): Promise<{ id: string }> {
  const values = toValues(input);
  assertLifecycle(values, null, input.lifecycleReason);
  try {
    const row = await writtenRow(
      ctx.tx.insert(committee).values(values).returning({ id: committee.id }),
    );
    await ctx.audit({
      action: "committee.created",
      entityType: "committee",
      entityId: row.id,
      after: { ...values, lifecycleReason: input.lifecycleReason ?? "" },
    });
    return row;
  } catch (error) {
    throw duplicateError(error, "committee_slug_unique", t("T-292"), "slug");
  }
}

/** Lo que la dirección edita de la ficha (ADR-058): publicar y el logo siguen con ADMIN. */
export const committeeProfileSchema = z.object({
  presentation: z.string().trim().max(20_000).default(""),
  contactUrl: z.union([z.literal(""), z.string().trim().url().max(500)]).default(""),
});

export type CommitteeProfileInput = z.infer<typeof committeeProfileSchema>;

export async function updateCommitteeProfile(
  ctx: CommandContext,
  id: string,
  input: CommitteeProfileInput,
): Promise<void> {
  const before = await requireRow(
    ctx.tx
      .select({ presentation: committee.presentation, contactUrl: committee.contactUrl })
      .from(committee)
      .where(eq(committee.id, id)),
  );
  const values = {
    presentation: input.presentation || null,
    contactUrl: input.contactUrl || null,
  };
  await ctx.tx.update(committee).set(values).where(eq(committee.id, id));
  await ctx.audit({
    action: "committee.profile-updated",
    entityType: "committee",
    entityId: id,
    before,
    after: values,
  });
}

export async function updateCommittee(
  ctx: CommandContext,
  id: string,
  input: CommitteeInput,
): Promise<void> {
  const before = await requireRow(
    ctx.tx.select().from(committee).where(eq(committee.id, id)).for("update"),
  );
  const values = { ...toValues(input), slug: before.slug }; // la sigla no cambia: es parte de la URL y del logo
  assertLifecycle(values, before, input.lifecycleReason);
  await ctx.tx.update(committee).set(values).where(eq(committee.id, id));
  await ctx.audit({
    action: "committee.updated",
    entityType: "committee",
    entityId: id,
    before,
    after: { ...values, lifecycleReason: input.lifecycleReason ?? "" },
  });
}
