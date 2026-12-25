import { type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

/** Lo que se buscó; si no existe, el comando se rechaza con `message`. */
export function requireFound<T>(
  value: T | null | undefined,
  message = t("T-032"),
  field?: string,
): T {
  if (!value) throw new DomainError(message, field);
  return value;
}

/** La fila que se buscó; si no existe, el comando se rechaza con `message`. */
export async function requireRow<Row>(
  query: PromiseLike<Row[]>,
  message?: string,
  field?: string,
): Promise<Row> {
  const [row] = await query;
  return requireFound(row, message, field);
}

/** La fila que deja una escritura con `returning` cuando la base siempre la devuelve. */
export async function writtenRow<Row>(write: PromiseLike<Row[]>): Promise<Row> {
  const [row] = await write;
  if (!row) throw new Error("La escritura no devolvió su fila");
  return row;
}

/**
 * Cuántas filas de `table` cumplen `where`, como columna de un select. La condición va con `eq()` o
 * `and()`: en un select sin joins, una columna suelta en la plantilla sale sin su tabla.
 */
export function countOf(table: PgTable, where: SQL | undefined): SQL<number> {
  return sql<number>`(select count(*) from ${table} where ${where})`.mapWith(Number);
}

/** La página que se pide; la primera es la 1. */
export interface PageRequest {
  page: number;
  pageSize: number;
}

export interface Page<Row> {
  rows: Row[];
  total: number;
}

/** Una página de `query`, que ya viene filtrada y ordenada, y el total de filas sin paginar. */
export async function readPage<Row>(
  { page, pageSize }: PageRequest,
  query: { limit(n: number): { offset(n: number): PromiseLike<Row[]> } },
  total: PromiseLike<number>,
): Promise<Page<Row>> {
  const [rows, n] = await Promise.all([query.limit(pageSize).offset((page - 1) * pageSize), total]);
  return { rows, total: n };
}
