import { eq, ilike, or, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// Condiciones de las listas con buscador y filtros: sin valor no hay condición.

/** Alguna de las columnas contiene `q`. */
export function containsText(q: string | undefined, ...columns: AnyPgColumn[]): SQL | undefined {
  return q ? or(...columns.map((column) => ilike(column, `%${q}%`))) : undefined;
}

/** Filtra por `value`; sin valor, o con uno que no es del enum de la columna, no filtra. */
export function filterBy(column: AnyPgColumn, value: string | undefined): SQL | undefined {
  if (!value || (column.enumValues && !column.enumValues.includes(value))) return undefined;
  return eq(column, value);
}
