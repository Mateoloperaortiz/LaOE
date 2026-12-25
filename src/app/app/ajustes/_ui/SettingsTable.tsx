import type { ReactNode } from "react";

/** Los registros de una sección: la última columna lleva la acción o la marca, con encabezado oculto. */
export function SettingsTable({
  caption,
  columns,
  actionColumn,
  children,
}: {
  caption: string;
  columns: readonly string[];
  actionColumn: string;
  children: ReactNode;
}) {
  return (
    <div className="settings-table-region rounded-[var(--radius-cartel)] border border-borde">
      <table className="settings-records w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="eyebrow bg-fondo-suave text-xs">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="px-4 py-3">
                {column}
              </th>
            ))}
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">{actionColumn}</span>
            </th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
