import type { ReactNode } from "react";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";

/** La tabla de solo lectura de los tableros del término; quien la usa escribe las filas. */
export function PlainTable({
  label,
  columns,
  gap = "pr-4",
  withActions = false,
  children,
}: {
  label: string;
  columns: readonly string[];
  gap?: "pr-3" | "pr-4";
  /** Una columna más, sin encabezado, para los botones de cada fila. */
  withActions?: boolean;
  children: ReactNode;
}) {
  return (
    <AdminTableRegion label={label} className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left">
            {columns.map((column) => (
              <th scope="col" key={column} className={`eyebrow py-2 ${gap} text-xs`}>
                {column}
              </th>
            ))}
            {withActions ? <th scope="col" className="py-2" /> : null}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </AdminTableRegion>
  );
}
