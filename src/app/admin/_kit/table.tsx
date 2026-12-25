import type { ReactNode } from "react";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";

export function HeadCells({ columns }: { columns: readonly string[] }) {
  return columns.map((column) => (
    <th key={column} scope="col">
      {column}
    </th>
  ));
}

type HeadProps = {
  columns: readonly string[];
  /** Una columna más, sin encabezado, para los botones de cada fila. */
  withActions?: boolean;
};

/** El encabezado de una tabla, con el aspecto que le da `admin.css`; `children` agrega la columna que no
 * lleva texto a la vista. */
export function TableHead({
  columns,
  withActions = false,
  children,
}: HeadProps & { children?: ReactNode }) {
  return (
    <thead>
      <tr className="text-left">
        <HeadCells columns={columns} />
        {children}
        {withActions ? <th scope="col" /> : null}
      </tr>
    </thead>
  );
}

/** La tabla de solo lectura de los tableros del término; quien la usa escribe las filas. */
export function PlainTable({
  label,
  children,
  ...head
}: HeadProps & { label: string; children: ReactNode }) {
  return (
    <AdminTableRegion label={label}>
      <table>
        <TableHead {...head} />
        <tbody>{children}</tbody>
      </table>
    </AdminTableRegion>
  );
}
