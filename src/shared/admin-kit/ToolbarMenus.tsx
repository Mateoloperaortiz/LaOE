"use client";

import { useEffect, useRef } from "react";
import { tList } from "@/shared/copy/client";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { LayoutColumnsIcon } from "@/shared/ui/icons/LayoutColumnsIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { COLUMNS_PARAM } from "./table-view";

export type SavedViews = {
  items: {
    id: string;
    name: string;
    href: string;
    shared: boolean;
    mine: boolean;
    current: boolean;
  }[];
  query: string;
  returnTo: string;
  save: (formData: FormData) => Promise<void>;
  remove: (formData: FormData) => Promise<void>;
};

/** Cierra el menú abierto dentro del contenedor al tocar o enfocar afuera, y con Escape. */
export function useDismissibleMenus() {
  const tools = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const openMenu = () => tools.current?.querySelector<HTMLDetailsElement>("details[open]");
    function closeOutside(event: Event) {
      const open = openMenu();
      if (open && event.target instanceof Node && !open.contains(event.target)) open.open = false;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const open = openMenu();
      if (!open) return;
      open.open = false;
      open.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return tools;
}

const summaryClass =
  "boton-secundario inline-flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-sm";

export function SavedViewsMenu({
  id,
  basePath,
  views,
}: {
  id: string;
  basePath: string;
  views: SavedViews;
}) {
  const [
    vistasLabel,
    guardarVista,
    nombreVista,
    compartirVista,
    guardarLabel,
    borrarLabel,
    compartida,
  ] = tList("T-4930");
  return (
    <details name={id} className="admin-views">
      <summary className={summaryClass}>
        {vistasLabel}
        {views.items.length ? ` (${views.items.length})` : ""}
      </summary>
      <div className="admin-columns-panel">
        {views.items.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {views.items.map((view) => (
              <li key={view.id} className="flex items-center justify-between gap-2">
                <Link
                  href={view.href}
                  aria-current={view.current ? "page" : undefined}
                  className="admin-view-link"
                >
                  {view.name}
                  {view.shared ? (
                    <span className="text-xs text-tinta-secundaria"> · {compartida}</span>
                  ) : null}
                </Link>
                {view.mine ? (
                  <form action={views.remove}>
                    <input type="hidden" name="__id" value={view.id} />
                    <input type="hidden" name="__returnTo" value={views.returnTo} />
                    <button
                      type="submit"
                      className="admin-inline-trigger opacity-100"
                      aria-label={`${borrarLabel}: ${view.name}`}
                      title={`${borrarLabel}: ${view.name}`}
                    >
                      <XIcon size={14} />
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <form action={views.save} className="flex flex-col gap-2 border-t border-borde pt-2">
          <input type="hidden" name="__basePath" value={basePath} />
          <input type="hidden" name="__query" value={views.query} />
          <p className="text-sm font-semibold">{guardarVista}</p>
          <label htmlFor={`${id}-vista`} className="sr-only">
            {nombreVista}
          </label>
          <input
            id={`${id}-vista`}
            name="name"
            required
            minLength={2}
            maxLength={60}
            placeholder={nombreVista}
            className="admin-input min-h-11 rounded-xl border border-borde bg-fondo px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="shared" />
            {compartirVista}
          </label>
          <button type="submit" className="boton-primario min-h-11 px-4 py-2 text-sm">
            {guardarLabel}
          </button>
        </form>
      </div>
    </details>
  );
}

type ColumnsMenuProps = {
  id: string;
  basePath: string;
  /** La búsqueda y los filtros que conserva el formulario. */
  query: Record<string, string>;
  columns: { key: string; label: string }[];
  visibleColumns: string[] | null;
};

export function ColumnsMenu({ id, basePath, query, columns, visibleColumns }: ColumnsMenuProps) {
  const [columnasLabel, aplicarLabel] = tList("T-4905");
  return (
    <details name={id} className="admin-columns">
      <summary className={summaryClass}>
        <LayoutColumnsIcon size={16} />
        {columnasLabel}
      </summary>
      <form action={basePath} method="get" className="admin-columns-panel">
        {Object.entries(query).map(([key, value]) =>
          value ? <input key={key} type="hidden" name={key} value={value} /> : null,
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{columnasLabel}</legend>
          {columns.map((column) => (
            <label key={column.key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name={COLUMNS_PARAM}
                value={column.key}
                defaultChecked={!visibleColumns || visibleColumns.includes(column.key)}
              />
              {column.label}
            </label>
          ))}
        </fieldset>
        <button type="submit" className="boton-primario min-h-11 px-4 py-2 text-sm">
          {aplicarLabel}
        </button>
      </form>
    </details>
  );
}
