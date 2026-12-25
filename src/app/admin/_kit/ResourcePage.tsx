import { notFound, redirect } from "next/navigation";
import { DOWNLOAD_SCREEN_PARAM } from "@/app/_lib/download";
import { type SearchParams, single } from "@/app/_lib/search";
import { exportLimitNotice } from "@/app/admin/_kit/export-limit-notice";
import { requireAdminActor } from "@/modules/identity";
import { listSavedViews, savedViewQuery } from "@/modules/system";
import {
  type AnyResource,
  buildHref,
  COLUMNS_PARAM,
  isInlineField,
  Pagination,
  ResourceToolbar,
} from "@/shared/admin-kit";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { deleteViewAction, saveViewAction } from "./actions";
import { DownloadNotice } from "./DownloadNotice";
import { batchActionsOf, readListView } from "./list-view";
import { BatchControls, ResourceRows } from "./ResourceRows";
import { resourceFields } from "./resource-fields";
import { batchPanel, formPanel } from "./resource-panels";

const PAGE_SIZE = 25;
type Props = {
  resource: AnyResource;
  searchParams: SearchParams;
  /** Ruta donde se monta el recurso cuando no es su basePath (ediciones bajo un evento). */
  basePath?: string;
  /** Los filtros de contexto acotan listado, exportación y formulario. */
  fixedFilters?: Record<string, string>;
  title?: string;
};

/** Cómo salió lo último que se hizo en la tabla: un lote, una vista guardada o un registro. */
function doneText(searchParams: SearchParams): string | null {
  const done = single(searchParams.lote_hechas);
  if (done) {
    const failed = single(searchParams.lote_fallidas);
    return t("T-4941", { hechas: Number(done) || 0, fallidas: Number(failed) || 0 });
  }
  if (single(searchParams.vista) === "guardada") return t("T-4931");
  return single(searchParams.guardado) === "1" ? t("T-259") : null;
}

// Página de recurso: listado y panel por URL, con los mismos comandos y permisos del módulo.
export async function ResourcePage({
  resource,
  searchParams,
  basePath = resource.basePath,
  fixedFilters = {},
  title = resource.names.plural,
}: Props) {
  const actor = await requireAdminActor(basePath);
  const view = await readListView({ resource, searchParams, basePath, fixedFilters });
  const { q, page, filters, filtered, visible, params, href: listHref } = view;
  const editId = single(searchParams.editar) || null;
  const creating = !editId && single(searchParams.nuevo) === "1";
  const rowError = single(searchParams.error);
  if ((editId && !resource.update) || (creating && !resource.create)) notFound();

  const { rows, total } = await resource.list({
    q,
    page,
    pageSize: PAGE_SIZE,
    filters: { ...filters, ...fixedFilters },
    actor: { personId: actor.personId, isAdmin: actor.isAdmin },
  });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > totalPages) {
    redirect(
      buildHref(basePath, {
        q,
        ...filters,
        [COLUMNS_PARAM]: params[COLUMNS_PARAM] ?? "",
        pagina: totalPages > 1 ? String(totalPages) : "",
        editar: editId ?? "",
        nuevo: creating ? "1" : "",
        guardado: single(searchParams.guardado) === "1" ? "1" : "",
        error: rowError,
      }),
    );
  }
  const createHref = buildHref(basePath, { ...params, nuevo: "1" });
  const inlineFields =
    resource.update && resource.inlineEdit
      ? (await resourceFields(resource)).filter(isInlineField)
      : [];

  // Vistas guardadas (ADR-170): las propias y las compartidas de esta tabla.
  const viewQuery = savedViewQuery(new URLSearchParams(params).toString());
  const savedViews = await listSavedViews(actor.personId, basePath);
  const batchKey = single(searchParams.lote);
  const batchAction = batchActionsOf(resource).find((item) => item.key === batchKey);

  let panel: React.ReactNode = null;
  if (batchAction) {
    panel = await batchPanel(view, batchAction, searchParams.ids);
  } else if (creating || editId) {
    panel = await formPanel(view, actor, editId, fixedFilters);
  }
  const done = doneText(searchParams);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="admin-resource-header flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-display-lg">{title}</h1>
          <p className="mt-2 text-sm text-tinta-suave" aria-live="polite">
            {t("T-1423", { n: total })}
          </p>
        </div>
        {resource.create ? (
          <Link
            href={createHref}
            scroll={false}
            data-admin-panel-trigger
            data-shortcut="crear-aqui"
            className="boton-calido min-h-11 px-5 py-2 text-sm"
          >
            {t("T-251")}
          </Link>
        ) : null}
      </div>
      {done ? (
        <output className="admin-feedback block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-3 text-sm font-semibold text-oe-navy">
          {done}
        </output>
      ) : null}
      <DownloadNotice searchParams={searchParams} />
      {exportLimitNotice(total)}
      {rowError ? (
        <p
          role="alert"
          className="admin-feedback rounded-xl border border-oe-orange bg-fondo-suave px-4 py-3 text-sm font-semibold"
        >
          {rowError}
        </p>
      ) : null}
      {total > 0 || filtered || visible || savedViews.length > 0 ? (
        <ResourceToolbar
          basePath={basePath}
          q={q}
          filters={view.filterDefinitions}
          filterValues={filters}
          labels={{
            search: t("T-250"),
            create: t("T-251"),
            exportCsv: t("T-255"),
            all: t("T-1434"),
          }}
          createHref={createHref}
          columns={resource.columns.map((column) => ({ key: column.key, label: column.label }))}
          visibleColumns={visible}
          views={{
            items: savedViews.map((saved) => ({
              id: saved.id,
              name: saved.name,
              href: saved.query ? `${basePath}?${saved.query}` : basePath,
              shared: saved.shared,
              mine: saved.ownerId === actor.personId,
              current: saved.query === viewQuery,
            })),
            query: viewQuery,
            returnTo: listHref,
            save: saveViewAction,
            remove: deleteViewAction,
          }}
          exportHref={buildHref(`/api/export/${resource.key}`, {
            q,
            ...filters,
            ...fixedFilters,
            // El exporte vuelve a esta pantalla si pide sesión o paso de seguridad (ADR-113).
            [DOWNLOAD_SCREEN_PARAM]: listHref,
          })}
          canCreate={false}
        />
      ) : null}
      <ResourceRows view={view} rows={rows} caption={title} inlineFields={inlineFields} />
      <BatchControls view={view} />
      <Pagination
        page={page}
        totalPages={totalPages}
        hrefFor={(target) =>
          buildHref(basePath, { ...params, pagina: target > 1 ? String(target) : "" })
        }
      />
      {panel}
    </div>
  );
}
