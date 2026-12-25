import { notFound, redirect } from "next/navigation";
import type { SearchParams } from "@/app/_lib/search";
import { type Actor, hasRecentStepUp } from "@/modules/identity";
import { type AnyResource, buildHref, ResourceForm, ResourcePanel } from "@/shared/admin-kit";
import type { RowAction } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { batchRowAction, saveResourceAction } from "./actions";
import { BATCH_LIMIT, type ListView, rowName } from "./list-view";
import { resourceFields } from "./resource-fields";

// Los paneles del listado. Son funciones y no componentes: el 404 y el paso de seguridad se
// resuelven antes de que la página empiece a responder.

function selectedIds(ids: SearchParams[string]): string[] {
  const all = (Array.isArray(ids) ? ids : [ids ?? ""]).flatMap((item) => item.split(","));
  return [...new Set(all.filter(Boolean))].slice(0, BATCH_LIMIT);
}

/** La vista previa de un lote: qué filas entran y a cuáles no les aplica la acción. */
export async function batchPanel(
  { resource, href }: ListView,
  action: RowAction<{ id: string }>,
  ids: SearchParams[string],
) {
  const found = (await Promise.all(selectedIds(ids).map((id) => resource.get(id)))).filter(
    (row) => row !== null,
  );
  const applies = found.filter((row) => action.applies?.(row) ?? true);
  const [confirm, cancel, notApplicable] = tList("T-4940");
  return (
    <ResourcePanel
      key={`${resource.key}:lote`}
      title={t("T-4938", { acción: action.label })}
      closeHref={href}
      closeLabel={t("T-291")}
    >
      <div className="flex flex-col gap-4">
        <p className="font-semibold">{t("T-4939", { n: applies.length, total: found.length })}</p>
        <ul className="m-0 flex max-h-80 list-none flex-col gap-1 overflow-y-auto p-0 text-sm">
          {found.map((row) => (
            <li key={row.id} className="flex justify-between gap-3">
              <span>{rowName(resource, row)}</span>
              {applies.includes(row) ? null : (
                <span className="text-tinta-secundaria">{notApplicable}</span>
              )}
            </li>
          ))}
        </ul>
        <form action={batchRowAction} className="flex flex-wrap gap-2">
          <input type="hidden" name="__resource" value={resource.key} />
          <input type="hidden" name="__action" value={action.key} />
          <input type="hidden" name="__returnTo" value={href} />
          {applies.map((row) => (
            <input key={row.id} type="hidden" name="ids" value={row.id} />
          ))}
          <button
            type="submit"
            disabled={applies.length === 0}
            className="boton-primario min-h-11 px-4 py-2 text-sm"
          >
            {confirm}
          </button>
          <Link href={href} className="boton-secundario min-h-11 px-4 py-2 text-sm">
            {cancel}
          </Link>
        </form>
      </div>
    </ResourcePanel>
  );
}

/** El alta (sin `editId`) o la edición de un registro. */
export async function formPanel(
  { resource, basePath, params, href }: ListView,
  actor: Actor,
  editId: string | null,
  fixedFilters: Record<string, string>,
) {
  const row = editId ? await resource.get(editId) : null;
  if (editId && !row) notFound();
  if (resource.stepUp && !hasRecentStepUp(actor)) {
    const returnTo = buildHref(basePath, {
      ...params,
      ...(editId ? { editar: editId } : { nuevo: "1" }),
    });
    redirect(`/ingresar/paso?next=${encodeURIComponent(returnTo)}`);
  }
  const fields = await resourceFields(resource);
  return (
    <ResourcePanel
      key={`${resource.key}:${editId ?? "new"}`}
      title={`${editId ? t("T-252") : t("T-251")} · ${resource.names.singular}`}
      closeHref={href}
      closeLabel={t("T-291")}
    >
      <ResourceForm
        resourceKey={resource.key}
        id={row ? row.id : null}
        returnTo={href}
        fields={fields}
        initialValues={row ? resource.toFormValues(row) : fixedFilters}
        action={saveResourceAction}
        cancelHref={href}
        labels={{ save: t("T-253"), cancel: t("T-254") }}
      />
    </ResourcePanel>
  );
}
