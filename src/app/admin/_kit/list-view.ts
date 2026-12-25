import { type SearchParams, single } from "@/app/_lib/search";
import {
  type AnyResource,
  buildHref,
  COLUMNS_PARAM,
  resolveFilters,
  visibleColumnKeys,
} from "@/shared/admin-kit";

/** La página de las tablas que no pasan por readListView. Son dos reglas: «2abc» acá es la 2; allá, la 1. */
export function pageOf(searchParams: SearchParams): number {
  return Math.max(1, Number.parseInt(single(searchParams.pagina) || "1", 10) || 1);
}

/** Lo que la dirección pide de un listado del kit, ya leído. */
export async function readListView({
  resource,
  searchParams,
  basePath,
  fixedFilters,
}: {
  resource: AnyResource;
  searchParams: SearchParams;
  basePath: string;
  fixedFilters: Record<string, string>;
}) {
  const q = single(searchParams.q).trim();
  const parsedPage = Number(single(searchParams.pagina) || "1");
  const page = Number.isSafeInteger(parsedPage) ? Math.max(1, parsedPage) : 1;
  const filterDefinitions = (await resolveFilters(resource)).filter(
    (filter) => !Object.hasOwn(fixedFilters, filter.key),
  );
  const filters: Record<string, string> = {};
  for (const { key } of filterDefinitions) {
    const value = single(searchParams[key]);
    if (value) filters[key] = value;
  }
  // Columnas a elección (ADR-167): viajan en la dirección y se conservan al paginar y editar.
  const visible = visibleColumnKeys(
    searchParams[COLUMNS_PARAM],
    resource.columns.map((column) => column.key),
  );
  const params: Record<string, string> = {
    q,
    pagina: page > 1 ? String(page) : "",
    ...filters,
    [COLUMNS_PARAM]: visible ? visible.join(",") : "",
  };
  return {
    resource,
    basePath,
    q,
    page,
    filterDefinitions,
    filters,
    filtered: Boolean(q || Object.keys(filters).length),
    visible,
    columns: visible
      ? resource.columns.filter((column) => visible.includes(column.key))
      : resource.columns,
    params,
    href: buildHref(basePath, params),
  };
}

export type ListView = Awaited<ReturnType<typeof readListView>>;

/** El nombre de una fila es lo que pinta su primera columna. */
export function rowName(resource: AnyResource, row: { id: string }): string {
  const value = resource.columns[0]?.render(row);
  if (value === null || value === undefined) return row.id;
  return typeof value === "object" ? value.text : String(value);
}

/** Las acciones de fila que el recurso deja correr por lote (ADR-170). */
export function batchActionsOf(resource: AnyResource) {
  return (resource.rowActions ?? []).filter(
    (action) => resource.batchActions?.includes(action.key) && resource.runRowAction,
  );
}

/** Tope de filas de un lote. */
export const BATCH_LIMIT = 100;

export const batchFormId = (resource: AnyResource) => `lote-${resource.key}`;
