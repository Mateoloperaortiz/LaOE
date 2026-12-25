"use client";

import { useRef } from "react";
import { tList } from "@/shared/copy/client";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { LayoutColumnsIcon } from "@/shared/ui/icons/LayoutColumnsIcon";
import { XIcon } from "@/shared/ui/icons/XIcon";
import { COLUMNS_PARAM } from "./table-view";
import { useDismissibleMenu } from "./use-dismissible-menu";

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
  const menu = useRef<HTMLDetailsElement>(null);
  useDismissibleMenu(menu, { closeOnFocusOut: true });
  const [viewsLabel, saveTitle, nameLabel, shareLabel, saveLabel, deleteLabel, sharedLabel] =
    tList("T-4930");
  return (
    <details ref={menu} name={id} className="admin-views">
      <summary className={summaryClass}>
        {viewsLabel}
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
                    <span className="text-xs text-tinta-secundaria"> · {sharedLabel}</span>
                  ) : null}
                </Link>
                {view.mine ? (
                  <form action={views.remove}>
                    <HiddenFields values={{ __id: view.id, __returnTo: views.returnTo }} />
                    <button
                      type="submit"
                      className="admin-inline-trigger opacity-100"
                      aria-label={`${deleteLabel}: ${view.name}`}
                      title={`${deleteLabel}: ${view.name}`}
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
          <HiddenFields values={{ __basePath: basePath, __query: views.query }} />
          <p className="text-sm font-semibold">{saveTitle}</p>
          <label htmlFor={`${id}-vista`} className="sr-only">
            {nameLabel}
          </label>
          <input
            id={`${id}-vista`}
            name="name"
            required
            minLength={2}
            maxLength={60}
            placeholder={nameLabel}
            className="admin-input min-h-11 rounded-xl border border-borde bg-fondo px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="shared" />
            {shareLabel}
          </label>
          <button type="submit" className="boton-primario min-h-11 px-4 py-2 text-sm">
            {saveLabel}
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
  const menu = useRef<HTMLDetailsElement>(null);
  useDismissibleMenu(menu, { closeOnFocusOut: true });
  const [columnsLabel, applyLabel] = tList("T-4905");
  return (
    <details ref={menu} name={id} className="admin-columns">
      <summary className={summaryClass}>
        <LayoutColumnsIcon size={16} />
        {columnsLabel}
      </summary>
      <form action={basePath} method="get" className="admin-columns-panel">
        {Object.entries(query).map(([key, value]) =>
          value ? <input key={key} type="hidden" name={key} value={value} /> : null,
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{columnsLabel}</legend>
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
          {applyLabel}
        </button>
      </form>
    </details>
  );
}
