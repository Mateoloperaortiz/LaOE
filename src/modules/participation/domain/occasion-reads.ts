import { and, asc, desc, eq, gte, ilike, inArray, lt, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Page, type PageRequest, readPage } from "@/db/rows";
import type { Executor } from "@/db/tx";
import { occasion, occasionKind } from "../schema";
import { OCCASION_STATUSES, type OccasionStatus } from "./occasion-pure";

// Ocasiones (ADR-006, ADR-035): ciclo DRAFT → OPEN → CLOSED, CANCELLED con motivo; fuera de borrador
// solo cambian título, descripción y lugar. Las lecturas cruzadas (término, comités, ediciones) se
// resuelven fuera de la transacción: aquí solo se tocan tablas propias.

export type OccasionRow = typeof occasion.$inferSelect;

interface OccasionListParams extends PageRequest {
  q: string;
  termId?: string | undefined;
  kind?: string | undefined;
  status?: string | undefined;
  committeeId?: string | undefined;
  /** Por defecto de la más reciente a la más vieja; "asc" para agendas (tablero del admin). */
  order?: "asc" | "desc" | undefined;
}

export interface OccasionListRow extends OccasionRow {
  approvedCount: number;
}

// SQL crudo con la tabla exterior calificada: dentro de una plantilla `sql` las columnas salen sin
// calificar y `"id"` resolvería al id de `ci`.
const approvedCount = sql<number>`(
  select count(*)::int from check_in ci
  where ci.occasion_id = occasion.id and ci.status = 'APPROVED' and ci.attendance_extent = 'FULL'
)`;

function listConditions(params: OccasionListParams) {
  const kind = occasionKind.enumValues.find((value) => value === params.kind);
  const status = OCCASION_STATUSES.find((value) => value === params.status);
  return and(
    params.q ? ilike(occasion.title, `%${params.q}%`) : undefined,
    params.termId ? eq(occasion.termId, params.termId) : undefined,
    kind ? eq(occasion.kind, kind) : undefined,
    status ? eq(occasion.status, status) : undefined,
    params.committeeId ? eq(occasion.committeeId, params.committeeId) : undefined,
  );
}

export async function listOccasions(params: OccasionListParams): Promise<Page<OccasionListRow>> {
  const where = listConditions(params);
  const db = getDb();
  const { rows, total } = await readPage(
    params,
    db
      .select({ row: occasion, approvedCount })
      .from(occasion)
      .where(where)
      .orderBy(params.order === "asc" ? asc(occasion.startsAt) : desc(occasion.startsAt)),
    db.$count(occasion, where),
  );
  return {
    rows: rows.map((item) => ({ ...item.row, approvedCount: item.approvedCount })),
    total,
  };
}

export async function getOccasion(id: string): Promise<OccasionListRow | null> {
  const [item] = await getDb()
    .select({ row: occasion, approvedCount })
    .from(occasion)
    .where(eq(occasion.id, id))
    .limit(1);
  return item ? { ...item.row, approvedCount: item.approvedCount } : null;
}

export async function getOccasionByPublicId(publicId: string): Promise<OccasionRow | null> {
  const [row] = await getDb()
    .select()
    .from(occasion)
    .where(eq(occasion.publicId, publicId))
    .limit(1);
  return row ?? null;
}

/** Ocasiones de un término en ciertos estados, de la más reciente a la más vieja. */
export async function listOccasionsForTerm(
  termId: string,
  statuses: readonly OccasionStatus[] = OCCASION_STATUSES,
  exec: Executor = getDb(),
): Promise<OccasionRow[]> {
  return exec
    .select()
    .from(occasion)
    .where(and(eq(occasion.termId, termId), inArray(occasion.status, [...statuses])))
    .orderBy(desc(occasion.startsAt));
}

interface CalendarOccasion {
  id: string;
  title: string;
  kind: OccasionRow["kind"];
  status: OccasionStatus;
  startsAt: Date;
  /** Null cuando la ocasión no dice hasta qué hora va. */
  endsAt: Date | null;
  committeeId: string | null;
}

/**
 * Las ocasiones que empiezan en un rango, sin las canceladas, para el Calendario y el Panorama de la
 * Operación (ADR-169). Quien la llama recorta por alcance.
 */
export async function listOccasionsBetween(from: Date, to: Date): Promise<CalendarOccasion[]> {
  return getDb()
    .select({
      id: occasion.id,
      title: occasion.title,
      kind: occasion.kind,
      status: occasion.status,
      startsAt: occasion.startsAt,
      endsAt: occasion.endsAt,
      committeeId: occasion.committeeId,
    })
    .from(occasion)
    .where(
      and(
        gte(occasion.startsAt, from),
        lt(occasion.startsAt, to),
        ne(occasion.status, "CANCELLED"),
      ),
    )
    .orderBy(asc(occasion.startsAt));
}

export async function countOpenOccasions(
  termId: string,
  exec: Executor = getDb(),
): Promise<number> {
  return exec.$count(occasion, and(eq(occasion.termId, termId), eq(occasion.status, "OPEN")));
}

interface OccasionRef {
  id: string;
  title: string;
  startsAt: Date;
  status: OccasionStatus;
}

const occasionRefColumns = {
  id: occasion.id,
  title: occasion.title,
  startsAt: occasion.startsAt,
  status: occasion.status,
};

/** Búsqueda por similitud sobre el título, para la paleta ⌘K. */
export async function searchOccasions(q: string): Promise<OccasionRef[]> {
  return getDb()
    .select(occasionRefColumns)
    .from(occasion)
    .where(or(sql`similarity(${occasion.title}, ${q}) > 0.2`, ilike(occasion.title, `%${q}%`)))
    .orderBy(sql`similarity(${occasion.title}, ${q}) desc`, asc(occasion.startsAt))
    .limit(8);
}

/** Ocasiones abiertas del término cuya ventana no venció, de la más próxima a la más lejana (agenda de Mi OE). */
export async function listMemberAgenda(
  termId: string,
  now = new Date(),
  limit = 6,
): Promise<OccasionRow[]> {
  return getDb()
    .select()
    .from(occasion)
    .where(
      and(
        eq(occasion.termId, termId),
        eq(occasion.status, "OPEN"),
        sql`${occasion.checkInClosesAt} > ${now}`,
      ),
    )
    .orderBy(asc(occasion.startsAt))
    .limit(limit);
}

/** Ocasiones por id, para mostrar títulos junto a check-ins y entradas. */
export async function getOccasionsByIds(ids: string[]): Promise<Map<string, OccasionRow>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await getDb().select().from(occasion).where(inArray(occasion.id, ids));
  return new Map(rows.map((row) => [row.id, row]));
}

/** Los partidos del Athletic que empiezan en un rango, sin los cancelados (ADR-197). */
export async function listAthleticMatches(from: Date, to: Date): Promise<OccasionRef[]> {
  return getDb()
    .select(occasionRefColumns)
    .from(occasion)
    .where(
      and(
        eq(occasion.category, "ATHLETIC_MATCH"),
        gte(occasion.startsAt, from),
        lt(occasion.startsAt, to),
        ne(occasion.status, "CANCELLED"),
      ),
    )
    .orderBy(asc(occasion.startsAt));
}
