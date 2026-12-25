"use client";

import { useEffect, useId, useRef } from "react";
import { t } from "@/shared/copy/client";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { ColumnsMenu, type SavedViews, SavedViewsMenu, useDismissibleMenus } from "./ToolbarMenus";
import { buildHref, COLUMNS_PARAM } from "./table-view";
import type { FilterDefinition } from "./types";

type Props = {
  basePath: string;
  q: string;
  filters: FilterDefinition[];
  filterValues: Record<string, string>;
  labels: { search: string; create: string; exportCsv: string; all: string };
  createHref: string;
  exportHref: string;
  canCreate: boolean;
  /** Las columnas de la tabla, para elegir cuáles se ven (ADR-167). */
  columns?: { key: string; label: string }[];
  /** Las visibles; `null` cuando se ven todas. */
  visibleColumns?: string[] | null;
  /** Vistas guardadas de esta tabla (ADR-170) y cómo guardar la actual. */
  views?: SavedViews;
};

type Chip = { key: string; text: string; href: string };

/** Una ficha por la búsqueda y otra por cada filtro activo; su enlace quita solo esa. */
function activeChips(
  filters: FilterDefinition[],
  query: Record<string, string>,
  hrefOf: (query: Record<string, string>) => string,
): Chip[] {
  const chip = (key: string, text: string) => ({
    key,
    text,
    href: hrefOf({ ...query, [key]: "" }),
  });
  return [
    ...(query.q ? [chip("q", t("T-4907", { q: query.q }))] : []),
    ...filters.flatMap((filter) => {
      const value = query[filter.key];
      if (!value) return [];
      const option = filter.options.find((item) => item.value === value);
      return [chip(filter.key, `${filter.label}: ${option?.label ?? value}`)];
    }),
  ];
}

/** Los filtros se ven abiertos en pantallas anchas; en el teléfono, solo si hay alguno activo. */
function useFilterDisclosure(activeFilters: number) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const sync = () => {
      if (disclosure.current) disclosure.current.open = media.matches || activeFilters > 0;
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [activeFilters]);
  return disclosure;
}

function ActiveFilters({ chips, clearHref }: { chips: Chip[]; clearHref: string }) {
  return (
    <ul className="admin-chips">
      {chips.map((chip) => (
        <li key={chip.key}>
          <Link
            href={chip.href}
            className="admin-chip"
            aria-label={t("T-4906", { filtro: chip.text })}
          >
            <span>{chip.text}</span>
            <XIcon size={14} />
          </Link>
        </li>
      ))}
      <li>
        <Link
          href={clearHref}
          className="inline-flex min-h-8 items-center text-sm font-semibold underline underline-offset-4"
        >
          {t("T-1422")}
        </Link>
      </li>
    </ul>
  );
}

function FilterFields({
  id,
  filters,
  values,
  allLabel,
}: {
  id: string;
  filters: FilterDefinition[];
  values: Record<string, string>;
  allLabel: string;
}) {
  return (
    <div className="admin-filter-fields flex min-w-0 flex-wrap items-end gap-3 pb-3">
      {filters.map((filter) => (
        <div key={filter.key} className="flex min-w-0 flex-1 basis-40 flex-col gap-2">
          <label htmlFor={`${id}-${filter.key}`} className="text-sm font-medium">
            {filter.label}
          </label>
          <select
            id={`${id}-${filter.key}`}
            name={filter.key}
            defaultValue={values[filter.key] ?? ""}
            className="admin-input min-h-11 w-full min-w-0 rounded-xl border border-borde bg-fondo px-3 py-2 text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-titulo"
          >
            <option value="">{allLabel}</option>
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ))}
      <button type="submit" className="boton-secundario min-h-11 px-4 py-2 text-sm">
        {t("T-1421")}
      </button>
    </div>
  );
}

// GET conserva una URL compartible. Cambiar búsqueda o filtros reinicia la paginación; las columnas
// elegidas se conservan. Cada filtro activo es una ficha que se quita sola.
export function ResourceToolbar({
  basePath,
  q,
  filters,
  filterValues,
  labels,
  createHref,
  exportHref,
  canCreate,
  columns = [],
  visibleColumns = null,
  views,
}: Props) {
  const id = useId();
  const visibleFilters = filters.filter((filter) => filter.options.length > 0);
  const activeFilters = visibleFilters.filter((filter) => Boolean(filterValues[filter.key])).length;
  const disclosure = useFilterDisclosure(activeFilters);
  const tools = useDismissibleMenus();
  const columnsParam = visibleColumns ? visibleColumns.join(",") : "";
  const keep = columnsParam ? { [COLUMNS_PARAM]: columnsParam } : {};
  const chips = activeChips(visibleFilters, { q, ...filterValues }, (query) =>
    buildHref(basePath, { ...query, ...keep }),
  );
  return (
    <div className="admin-resource-toolbar">
      <ActionForm
        key={`${q}:${JSON.stringify(filterValues)}`}
        action={basePath}
        method="get"
        className="contents"
      >
        {columnsParam ? <input type="hidden" name={COLUMNS_PARAM} value={columnsParam} /> : null}
        <div className="admin-resource-search flex min-w-0 items-center gap-2">
          <label htmlFor={`${id}-q`} className="sr-only">
            {labels.search}
          </label>
          <input
            id={`${id}-q`}
            name="q"
            type="search"
            defaultValue={q}
            placeholder={labels.search}
            className="admin-input min-w-0 flex-1 rounded-control border border-linea bg-superficie px-3 py-2 text-tinta placeholder:text-tinta-secundaria"
          />
          <button type="submit" className="boton-secundario">
            {labels.search}
          </button>
        </div>
        {visibleFilters.length > 0 ? (
          <details ref={disclosure} open={activeFilters > 0} className="admin-filter-disclosure">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-titulo">
              {t("T-1420")}
              {activeFilters ? ` (${activeFilters})` : ""}
            </summary>
            <FilterFields
              id={id}
              filters={visibleFilters}
              values={filterValues}
              allLabel={labels.all}
            />
          </details>
        ) : null}
      </ActionForm>
      {chips.length > 0 ? (
        <ActiveFilters chips={chips} clearHref={buildHref(basePath, keep)} />
      ) : null}
      <div className="admin-resource-tools" ref={tools}>
        {views ? <SavedViewsMenu id={id} basePath={basePath} views={views} /> : null}
        {columns.length > 1 ? (
          <ColumnsMenu
            id={id}
            basePath={basePath}
            query={{ q, ...filterValues }}
            columns={columns}
            visibleColumns={visibleColumns}
          />
        ) : null}
        <a href={exportHref} className="boton-secundario min-h-11 px-4 py-2 text-sm">
          {labels.exportCsv}
        </a>
        {canCreate ? (
          <Link href={createHref} className="boton-calido min-h-11 px-4 py-2 text-sm">
            {labels.create}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
