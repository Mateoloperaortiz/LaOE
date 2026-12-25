import { eq, ilike, or, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// Condiciones de las listas con buscador y filtros: sin valor no hay condición.

/** Alguna de las columnas contiene `q`. */
export function containsText(q: string | undefined, ...columns: AnyPgColumn[]): SQL | undefined {
  return q ? or(...columns.map((column) => ilike(column, `%${q}%`))) : undefined;
}

/** Se parece a `q` por trigramas (`pg_trgm`) o lo contiene tal cual: lo que usan los buscadores. */
export function resembles(column: AnyPgColumn, q: string): SQL | undefined {
  return or(sql`similarity(${column}, ${q}) > 0.2`, containsText(q, column));
}

/** Filtra por `value`; sin valor, o con uno que no es del enum de la columna, no filtra. */
export function filterBy(column: AnyPgColumn, value: string | undefined): SQL | undefined {
  if (!value || (column.enumValues && !column.enumValues.includes(value))) return undefined;
  return eq(column, value);
}
