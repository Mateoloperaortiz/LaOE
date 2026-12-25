import { and, count, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { inboxItem } from "../schema";
import { unlessAnonymized } from "./unless-anonymized";

// El centro de avisos de Mi OE (ADR-166): lo que le llegó a la persona por el bus de notificaciones o
// por una campaña, para volver a leerlo.

const INBOX_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Lo que se guarda de un texto: un correo largo no llena la tabla. */
const INBOX_BODY_MAX = 4000;
const INBOX_PAGE_SIZE = 50;

type InboxKind = (typeof inboxItem.$inferSelect)["kind"];

/** Los filtros de `/app/avisos` en el orden de T-4886. */
export const INBOX_FILTER_KEYS = [
  "cartelera",
  "recordatorios",
  "juegos",
  "puntos",
  "tramites",
  "campanas",
] as const;

export type InboxFilter = (typeof INBOX_FILTER_KEYS)[number];

/** Qué tipos reúne cada filtro. */
const INBOX_FILTERS: Record<InboxFilter, readonly InboxKind[]> = {
  cartelera: ["ANNOUNCEMENT"],
  recordatorios: ["REMINDER", "SURVEY"],
  juegos: ["WORDLE", "GAMER_STREAK"],
  puntos: ["POINTS"],
  tramites: ["TRANSACTIONAL"],
  campanas: ["CAMPAIGN"],
};

/** El filtro al que pertenece un tipo: la etiqueta que lleva cada aviso en la lista. */
export function kindFilter(kind: InboxKind): InboxFilter {
  return INBOX_FILTER_KEYS.find((key) => INBOX_FILTERS[key].includes(kind)) ?? "tramites";
}

interface InboxEntry {
  kind: InboxKind;
  title: string;
  body: string;
  href: string | null;
  dedupeKey: string;
}

/** Un enlace del aviso solo si es un camino de la casa: nunca otro dominio. */
function inboxHref(url: string | null | undefined): string | null {
  return url?.startsWith("/") && !url.startsWith("//") ? url : null;
}

/** Guarda el aviso de una persona una sola vez por clave, si no fue anonimizada. */
export async function recordInbox(personId: string, entry: InboxEntry): Promise<boolean> {
  const written = await unlessAnonymized(personId, async (tx) => {
    const rows = await tx
      .insert(inboxItem)
      .values({
        personId,
        kind: entry.kind,
        title: entry.title,
        body: entry.body.slice(0, INBOX_BODY_MAX),
        href: inboxHref(entry.href),
        dedupeKey: entry.dedupeKey,
      })
      .onConflictDoNothing()
      .returning({ id: inboxItem.id });
    return rows.length > 0;
  });
  return written ?? false;
}

export const inboxColumns = {
  id: inboxItem.id,
  kind: inboxItem.kind,
  title: inboxItem.title,
  body: inboxItem.body,
  href: inboxItem.href,
  readAt: inboxItem.readAt,
  createdAt: inboxItem.createdAt,
};

/** Los avisos de la persona, del más nuevo al más viejo. */
export async function listInbox(
  personId: string,
  filter: InboxFilter | null,
  limit = INBOX_PAGE_SIZE,
): Promise<Array<Pick<typeof inboxItem.$inferSelect, keyof typeof inboxColumns>>> {
  return getDb()
    .select(inboxColumns)
    .from(inboxItem)
    .where(
      and(
        eq(inboxItem.personId, personId),
        filter ? inArray(inboxItem.kind, [...INBOX_FILTERS[filter]]) : undefined,
      ),
    )
    .orderBy(desc(inboxItem.createdAt), desc(inboxItem.id))
    .limit(limit);
}

/** Cuántos avisos sin leer tiene la persona: el número de la campana. */
export async function countUnreadInbox(personId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(inboxItem)
    .where(and(eq(inboxItem.personId, personId), isNull(inboxItem.readAt)));
  return row?.n ?? 0;
}

/** Marca leído un aviso de la persona y devuelve su enlace; el de otra no se encuentra (ADR-072). */
export async function openInboxItem(
  personId: string,
  itemId: string,
  now = new Date(),
): Promise<{ href: string | null } | null> {
  const db = getDb();
  const own = and(eq(inboxItem.id, itemId), eq(inboxItem.personId, personId));
  const [row] = await db
    .select({ href: inboxItem.href, readAt: inboxItem.readAt })
    .from(inboxItem)
    .where(own);
  if (!row) {
    return null;
  }
  if (!row.readAt) {
    await db.update(inboxItem).set({ readAt: now }).where(own);
  }
  return { href: row.href };
}

/** «Marcar todo como leído»: solo lo de la persona y solo lo que seguía sin leer. */
export async function markInboxRead(personId: string, now = new Date()): Promise<number> {
  const rows = await getDb()
    .update(inboxItem)
    .set({ readAt: now })
    .where(and(eq(inboxItem.personId, personId), isNull(inboxItem.readAt)))
    .returning({ id: inboxItem.id });
  return rows.length;
}

/** La limpieza diaria: borra lo que llegó hace más de 90 días, leído o no. */
export async function pruneInbox(now = new Date(), exec: Executor = getDb()): Promise<number> {
  const rows = await exec
    .delete(inboxItem)
    .where(lt(inboxItem.createdAt, new Date(now.getTime() - INBOX_RETENTION_DAYS * DAY_MS)))
    .returning({ id: inboxItem.id });
  return rows.length;
}

/** Al anonimizar a la persona se van todos sus avisos. */
export async function deleteInboxFor(personId: string): Promise<number> {
  const rows = await getDb()
    .delete(inboxItem)
    .where(eq(inboxItem.personId, personId))
    .returning({ id: inboxItem.id });
  return rows.length;
}
