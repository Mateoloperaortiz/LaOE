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
import { pageCount } from "@/shared/lib/pages";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { deleteViewAction, saveViewAction } from "./actions";
import { DownloadNotice } from "./DownloadNotice";
import { listNotice } from "./list-notice";
import { batchActionsOf, type ListView, readListView } from "./list-view";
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

/** Las vistas guardadas de la tabla (ADR-170), las propias y las compartidas, con la actual marcada. */
async function savedViewsOf({ basePath, params, href }: ListView, personId: string) {
  const query = savedViewQuery(new URLSearchParams(params).toString());
  const saved = await listSavedViews(personId, basePath);
  return {
    items: saved.map((view) => ({
      id: view.id,
      name: view.name,
      href: view.query ? `${basePath}?${view.query}` : basePath,
      shared: view.shared,
      mine: view.ownerId === personId,
      current: view.query === query,
    })),
    query,
    returnTo: href,
    save: saveViewAction,
    remove: deleteViewAction,
  };
}

function Header({
  title,
  total,
  createHref,
}: {
  title: string;
  total: number;
  createHref: string | null;
}) {
  return (
    <div className="admin-resource-header flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-display-lg">{title}</h1>
        <p className="mt-2 text-sm text-tinta-suave" aria-live="polite">
          {t("T-1423", { n: total })}
        </p>
      </div>
      {createHref ? (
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
  );
}

/** La última página que sí existe, con el panel y el aviso que ya traía la dirección. */
function lastPageHref(
  { basePath, q, filters, params }: ListView,
  totalPages: number,
  searchParams: SearchParams,
  { editId, creating }: { editId: string | null; creating: boolean },
): string {
  return buildHref(basePath, {
    q,
    ...filters,
    [COLUMNS_PARAM]: params[COLUMNS_PARAM] ?? "",
    pagina: totalPages > 1 ? String(totalPages) : "",
    editar: editId ?? "",
    nuevo: creating ? "1" : "",
    guardado: single(searchParams.guardado) === "1" ? "1" : "",
    error: single(searchParams.error),
  });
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
  const { q, page, filters, params } = view;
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
  const totalPages = pageCount(total, PAGE_SIZE);
  if (page > totalPages) {
    redirect(lastPageHref(view, totalPages, searchParams, { editId, creating }));
  }
  const inlineFields =
    resource.update && resource.inlineEdit
      ? (await resourceFields(resource)).filter(isInlineField)
      : [];

  const views = await savedViewsOf(view, actor.personId);
  const batchKey = single(searchParams.lote);
  const batchAction = batchActionsOf(resource).find((item) => item.key === batchKey);

  let panel: React.ReactNode = null;
  if (batchAction) {
    panel = await batchPanel(view, batchAction, searchParams.ids);
  } else if (creating || editId) {
    panel = await formPanel(view, actor, editId, fixedFilters);
  }
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Header
        title={title}
        total={total}
        createHref={resource.create ? buildHref(basePath, { ...params, nuevo: "1" }) : null}
      />
      {listNotice(doneText(searchParams))}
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
      {total > 0 || view.filtered || view.visible || views.items.length > 0 ? (
        <ResourceToolbar
          basePath={basePath}
          q={q}
          filters={view.filterDefinitions}
          filterValues={filters}
          columns={resource.columns.map((column) => ({ key: column.key, label: column.label }))}
          visibleColumns={view.visible}
          views={views}
          exportHref={buildHref(`/api/export/${resource.key}`, {
            q,
            ...filters,
            ...fixedFilters,
            // El exporte vuelve a esta pantalla si pide sesión o paso de seguridad (ADR-113).
            [DOWNLOAD_SCREEN_PARAM]: view.href,
          })}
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
