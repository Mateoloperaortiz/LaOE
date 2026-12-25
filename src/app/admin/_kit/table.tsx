import type { ReactNode } from "react";
import { AdminTableRegion } from "@/shared/admin-kit/AdminTableRegion";

const LOOK = {
  plain: "eyebrow py-2 pr-4 text-xs",
  tight: "eyebrow py-2 pr-3 text-xs",
  boxed: "px-3 py-2",
  dense: "px-2 py-1 font-semibold",
  bare: "py-2",
};

type HeadProps = { columns: readonly string[]; look?: keyof typeof LOOK };

export function HeadCells({ columns, look = "plain" }: HeadProps) {
  return columns.map((column) => (
    <th key={column} scope="col" className={LOOK[look]}>
      {column}
    </th>
  ));
}

/** El encabezado de las tablas con borde; `children` agrega la columna que no lleva texto a la vista. */
export function TableHead({
  columns,
  children,
}: {
  columns: readonly string[];
  children?: ReactNode;
}) {
  return (
    <thead className="eyebrow bg-fondo-suave text-xs">
      <tr>
        <HeadCells columns={columns} look="boxed" />
        {children}
      </tr>
    </thead>
  );
}

/** El encabezado de las tablas sin borde. */
export function PlainTableHead({
  columns,
  look = "plain",
  withActions = false,
}: HeadProps & {
  /** Una columna más, sin encabezado, para los botones de cada fila. */
  withActions?: boolean;
}) {
  return (
    <thead>
      <tr className="text-left">
        <HeadCells columns={columns} look={look} />
        {withActions ? <th scope="col" className="py-2" /> : null}
      </tr>
    </thead>
  );
}

/** La tabla de solo lectura de los tableros del término; quien la usa escribe las filas. */
export function PlainTable({
  label,
  children,
  ...head
}: Parameters<typeof PlainTableHead>[0] & { label: string; children: ReactNode }) {
  return (
    <AdminTableRegion label={label} className="overflow-x-auto">
      <table className="w-full text-sm">
        <PlainTableHead {...head} />
        <tbody>{children}</tbody>
      </table>
    </AdminTableRegion>
  );
}
