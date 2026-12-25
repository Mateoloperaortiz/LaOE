import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Badge } from "@/shared/ui/Badge";
import { TableSelectAll } from "@/shared/ui/TableSelectAll";
import { ResourceActionMenu } from "./ResourceActionMenu";
import type { Badge as BadgeColor, CellValue, Column, RowAction, RowLink } from "./types";

type Props<Row extends { id: string }> = {
  columns: Column<Row>[];
  rows: Row[];
  /** Sin editHref no hay botón de editar (recursos que solo crean o revocan). */
  editHref?: ((row: Row) => string) | undefined;
  labels: { edit: string; empty: string; emptyHelp?: string };
  caption?: string;
  emptyAction?: { href: string; label: string } | undefined;
  rowActions?: RowAction<Row>[];
  rowLinks?: RowLink<Row>[];
  rowActionForm?: (row: Row, action: RowAction<Row>) => React.ReactNode;
  /** Casillas por fila para el lote (ADR-170): el formulario de la barra y sus nombres. */
  selection?: { form: string; name: string; allLabel: string; rowLabel: (row: Row) => string };
  /** La celda editable de una columna (ADR-167), o `null` para la de siempre. */
  inlineCell?: (row: Row, column: Column<Row>, display: React.ReactNode) => React.ReactNode | null;
};

// El recurso conserva su clasificación. En una tabla de trabajo usamos los tonos
// de la capa funcional y hacemos legible el estado también en tema oscuro.
const TONE = {
  amarillo: "neutral",
  naranja: "warning",
  azul: "info",
  sky: "info",
  navy: "neutral",
  paper: "neutral",
  cream: "neutral",
  "yellow-soft": "warning",
} as const satisfies Record<BadgeColor, string>;

function Cell({ value }: { value: CellValue }) {
  if (value === null) return <span className="text-tinta-suave">—</span>;
  if (typeof value === "object") {
    if ("href" in value) {
      const link = value.href.startsWith("/admin") ? (
        <Link href={value.href} className="font-semibold">
          {value.text}
        </Link>
      ) : (
        <a href={value.href} target="_blank" rel="noopener noreferrer" className="font-semibold">
          {value.text}
        </a>
      );
      return value.note ? (
        <>
          {link}
          <span className="mt-1 block text-xs font-semibold text-tinta-suave">{value.note}</span>
        </>
      ) : (
        link
      );
    }
    return (
      <Badge className="admin-cell-badge" tone={TONE[value.badge]}>
        {value.text}
      </Badge>
    );
  }
  return <>{value}</>;
}

function EmptyTable({
  labels,
  action,
}: {
  labels: Props<{ id: string }>["labels"];
  action: { href: string; label: string } | undefined;
}) {
  return (
    <div className="admin-empty-state flex flex-col items-start gap-3 rounded-xl border border-borde bg-fondo px-6 py-8">
      <p className="font-semibold">{labels.empty}</p>
      {labels.emptyHelp ? <p className="text-sm text-tinta-suave">{labels.emptyHelp}</p> : null}
      {action ? (
        <Link href={action.href} className="boton-calido min-h-11 px-4 py-2 text-sm">
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

type RowControlsProps<Row extends { id: string }> = {
  row: Row;
  editHref: Props<Row>["editHref"];
  editLabel: string;
  rowActions: RowAction<Row>[];
  rowLinks: RowLink<Row>[];
  rowActionForm: Props<Row>["rowActionForm"];
};

/** Los enlaces de la fila, el de editar y sus acciones: con más de una, van en un menú. */
function RowControls<Row extends { id: string }>({
  row,
  editHref,
  editLabel,
  rowActions,
  rowLinks,
  rowActionForm,
}: RowControlsProps<Row>) {
  const actions = rowActions.filter((action) => action.applies?.(row) ?? true);
  const actionControls = actions.map((action) => (
    <div key={action.key}>{rowActionForm?.(row, action)}</div>
  ));
  return (
    <div className="flex flex-wrap items-start gap-2">
      {rowLinks.map((link) => (
        <Link
          key={link.key}
          href={link.href(row)}
          aria-label={link.ariaLabel?.(row)}
          className="boton-secundario min-h-11 px-4 py-2 text-sm"
        >
          {link.label}
        </Link>
      ))}
      {editHref ? (
        <Link
          href={editHref(row)}
          scroll={false}
          data-admin-panel-trigger
          data-shortcut="editar"
          className="boton-secundario min-h-11 px-4 py-2 text-sm"
        >
          {editLabel}
        </Link>
      ) : null}
      {actions.length > 1 ? (
        <ResourceActionMenu label={t("T-1426")}>{actionControls}</ResourceActionMenu>
      ) : (
        actionControls
      )}
    </div>
  );
}

export function ResourceTable<Row extends { id: string }>({
  columns,
  rows,
  editHref,
  labels,
  caption = t("T-1432"),
  emptyAction,
  rowActions = [],
  rowLinks = [],
  rowActionForm,
  inlineCell,
  selection,
}: Props<Row>) {
  if (rows.length === 0) {
    return <EmptyTable labels={labels} action={emptyAction} />;
  }
  const hasActions = Boolean(editHref || rowLinks.length || (rowActionForm && rowActions.length));
  return (
    <section
      aria-label={caption}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: el teclado puede desplazar una tabla ancha dentro de esta región.
      tabIndex={0}
      className="admin-table-region min-w-0 max-w-full overflow-x-auto rounded-xl border border-borde focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-titulo"
    >
      <table className="admin-resource-table w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-fondo-suave text-xs">
          <tr>
            {selection ? (
              <th scope="col" className="admin-table-heading w-10 px-4 py-3">
                <TableSelectAll
                  form={selection.form}
                  name={selection.name}
                  label={selection.allLabel}
                />
              </th>
            ) : null}
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`admin-table-heading px-4 py-3 ${column.className ?? ""}`}
              >
                {column.label}
              </th>
            ))}
            {hasActions ? (
              <th scope="col" className="admin-table-heading px-4 py-3">
                {t("T-1426")}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-row className="admin-table-row border-t border-borde align-top">
              {selection ? (
                <td className="admin-table-cell w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    form={selection.form}
                    name={selection.name}
                    value={row.id}
                    data-row-select
                    aria-label={selection.rowLabel(row)}
                  />
                </td>
              ) : null}
              {columns.map((column) => {
                const display = <Cell value={column.render(row)} />;
                return (
                  <td
                    key={column.key}
                    data-label={column.label}
                    className={`admin-table-cell px-4 py-3 ${column.className ?? ""}`}
                  >
                    {inlineCell?.(row, column, display) ?? display}
                  </td>
                );
              })}
              {hasActions ? (
                <td data-label={t("T-1426")} className="admin-table-actions px-4 py-3">
                  <RowControls
                    row={row}
                    editHref={editHref}
                    editLabel={labels.edit}
                    rowActions={rowActions}
                    rowLinks={rowLinks}
                    rowActionForm={rowActionForm}
                  />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
