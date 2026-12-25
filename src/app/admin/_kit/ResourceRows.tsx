import { type AnyResource, buildHref, ResourceTable } from "@/shared/admin-kit";
import { InlineEditCell } from "@/shared/admin-kit/InlineEditCell";
import type { FieldDefinition } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { BatchBar } from "@/shared/ui/BatchBar";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { ListShortcuts } from "@/shared/ui/ListShortcuts";
import { SubmitButton } from "@/shared/ui/SubmitButton";
import { inlineEditAction, rowActionAction } from "./actions";
import { batchActionsOf, batchFormId, type ListView, rowName } from "./list-view";

type Row = Awaited<ReturnType<AnyResource["list"]>>["rows"][number];

/** Lo que la celda editable usa del campo: es lo único que viaja al navegador. */
function inlineField({ name, label, type, options, emptyOption, required }: FieldDefinition) {
  return {
    name,
    label,
    type,
    ...(options ? { options } : {}),
    ...(emptyOption ? { emptyOption } : {}),
    ...(required ? { required } : {}),
  };
}

/** La tabla del listado, con sus acciones por fila, sus celdas editables y las casillas del lote. */
export function ResourceRows({
  view,
  rows,
  caption,
  inlineFields,
}: {
  view: ListView;
  rows: Row[];
  caption: string;
  inlineFields: FieldDefinition[];
}) {
  const { resource, basePath, params, href, filtered } = view;
  const selection = batchActionsOf(resource).length > 0 && {
    form: batchFormId(resource),
    name: "ids",
    allLabel: tList("T-4935")[0],
    rowLabel: (row: Row) => t("T-4936", { fila: rowName(resource, row) }),
  };
  return (
    <ListShortcuts>
      <ResourceTable
        columns={view.columns}
        rows={rows}
        {...(selection ? { selection } : {})}
        caption={caption}
        editHref={
          resource.update ? (row) => buildHref(basePath, { ...params, editar: row.id }) : undefined
        }
        labels={{
          edit: t("T-252"),
          empty: filtered ? t("T-256") : t("T-1424"),
          ...(!filtered && resource.create ? { emptyHelp: t("T-1425") } : {}),
        }}
        emptyAction={filtered ? { href: basePath, label: t("T-1422") } : undefined}
        rowActions={resource.rowActions ?? []}
        rowLinks={resource.rowLinks ?? []}
        rowActionForm={(row, action) => (
          <ActionForm action={rowActionAction}>
            <HiddenFields
              values={{
                __resource: resource.key,
                __action: action.key,
                __id: row.id,
                __returnTo: href,
              }}
            />
            <SubmitButton className="boton-secundario min-h-11 px-4 py-2 text-sm disabled:cursor-wait disabled:opacity-60">
              {action.label}
            </SubmitButton>
          </ActionForm>
        )}
        inlineCell={(row, column, display) => {
          const fieldName = resource.inlineEdit?.[column.key];
          const field = inlineFields.find((item) => item.name === fieldName);
          if (!field) return null;
          return (
            <InlineEditCell
              resourceKey={resource.key}
              id={row.id}
              field={inlineField(field)}
              value={resource.toFormValues(row)[field.name] ?? ""}
              returnTo={href}
              action={inlineEditAction}
            >
              {display}
            </InlineEditCell>
          );
        }}
      />
    </ListShortcuts>
  );
}

/** La barra que aparece al marcar filas y lleva a la vista previa del lote (ADR-170). */
export function BatchControls({ view: { resource, basePath, params } }: { view: ListView }) {
  const actions = batchActionsOf(resource);
  if (actions.length === 0) return null;
  const form = batchFormId(resource);
  const [, actionLabel, preview] = tList("T-4935");
  const [one, other] = tList("T-4937");
  return (
    <BatchBar form={form} name="ids" countLabel={{ one, other }} action={basePath}>
      {Object.entries(params).map(([key, value]) =>
        value && key !== "pagina" ? (
          <input key={key} type="hidden" name={key} value={value} />
        ) : null,
      )}
      <label className="sr-only" htmlFor={`${form}-accion`}>
        {actionLabel}
      </label>
      <select
        id={`${form}-accion`}
        name="lote"
        className="admin-input min-h-9 rounded-xl border border-borde bg-fondo px-2 text-sm"
      >
        {actions.map((action) => (
          <option key={action.key} value={action.key}>
            {action.label}
          </option>
        ))}
      </select>
      <button type="submit" className="boton-primario min-h-9 px-3 py-1 text-sm">
        {preview}
      </button>
    </BatchBar>
  );
}
