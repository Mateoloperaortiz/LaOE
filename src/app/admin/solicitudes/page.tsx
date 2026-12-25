import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { type SearchParams, single } from "@/app/_lib/search";
import { pageOf } from "@/app/admin/_kit/list-view";
import {
  getRequest,
  getRequestByTask,
  listRequests,
  REQUEST_KINDS,
  REQUEST_STATUSES,
} from "@/modules/crm";
import { requireAdminActor } from "@/modules/identity";
import { getCurrentTerm, nextTermCode } from "@/modules/terms";
import { buildHref, Pagination } from "@/shared/admin-kit";
import { t, tLabels, tList } from "@/shared/copy";
import { isRecordId } from "@/shared/lib/record-id";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { RequestPanel } from "./_ui/PanelSolicitud";
import { RequestsTable } from "./_ui/RequestsTable";

// Bandeja de solicitudes (06-mapa-del-sitio.md, ADR-037): filtros por estado y tipo y el panel de
// decisión por URL (?solicitud=<id>, o ?tarea=<id> desde la tarea).

export const metadata: Metadata = { title: t("T-997") };

const BASE = "/admin/solicitudes";
const PAGE_SIZE = 25;

/** La primera página va sin parámetro. */
function pageParam(page: number): string {
  return page > 1 ? String(page) : "";
}

/** La solicitud que abre la URL: por su id o por el de su tarea. */
function openRequest(requestId: string, taskId: string) {
  if (isRecordId(requestId)) return getRequest(requestId);
  return isRecordId(taskId) ? getRequestByTask(taskId) : null;
}

export default async function Page({ searchParams }: PageProps<"/admin/solicitudes">) {
  await requireAdminActor(BASE);
  const search: SearchParams = await searchParams;
  const status = single(search.estado) || "PENDING";
  const kind = single(search.tipo);
  const page = pageOf(search);
  const requestId = single(search.solicitud);
  const taskId = single(search.tarea);
  const error = single(search.error);
  const decision = single(search.decidida);
  const [result, selected, term] = await Promise.all([
    listRequests({
      status: status === "ALL" ? undefined : status,
      kind: kind || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    openRequest(requestId, taskId),
    getCurrentTerm(),
  ]);
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  if ((requestId || taskId) && !selected) notFound();
  if (page > totalPages) {
    redirect(
      buildHref(BASE, {
        estado: status,
        tipo: kind,
        pagina: pageParam(totalPages),
        solicitud: requestId,
        tarea: taskId,
      }),
    );
  }
  const listParams = { estado: status, tipo: kind, pagina: pageParam(page) };
  const decidedLabel = decision
    ? t("T-1008", { estado: tList("T-876")[decision === "APPROVED" ? 1 : 2].toLowerCase() })
    : null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-display-lg">{t("T-997")}</h1>
      <DoneNotice look="box">{decidedLabel}</DoneNotice>
      <ErrorNotice look="box">{error && !selected ? error : null}</ErrorNotice>
      <RequestFilters status={status} kind={kind} />
      {result.rows.length === 0 ? (
        <p className="text-tinta-suave">{t("T-1000")}</p>
      ) : (
        <RequestsTable
          rows={result.rows}
          hrefFor={(id) => buildHref(BASE, { ...listParams, solicitud: id })}
        />
      )}
      <Pagination
        page={page}
        totalPages={totalPages}
        hrefFor={(target) => buildHref(BASE, { ...listParams, pagina: String(target) })}
      />
      {selected ? (
        <RequestPanel
          request={selected}
          closeHref={buildHref(BASE, listParams)}
          returnTo={buildHref(BASE, { ...listParams, solicitud: selected.id })}
          error={error}
          nextTermCode={term ? nextTermCode(term.code) : null}
        />
      ) : null}
    </div>
  );
}

function RequestFilters({ status, kind }: { status: string; kind: string }) {
  const columns = tList("T-998");
  const statusValues = [...REQUEST_STATUSES, "ALL"] as const;
  const statusFilters = tLabels("T-999", statusValues);
  const kindFilters = tLabels("T-1057", REQUEST_KINDS);
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-borde bg-fondo p-4">
      <nav aria-label={columns[4]} className="flex flex-wrap gap-2">
        {statusValues.map((value) => (
          <Link
            key={value}
            href={buildHref(BASE, { estado: value, tipo: kind })}
            aria-current={status === value ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${status === value ? "bg-oe-navy text-oe-paper" : "bg-fondo-suave"}`}
          >
            {statusFilters[value]}
          </Link>
        ))}
      </nav>
      <nav aria-label={columns[1]} className="flex flex-wrap gap-2">
        <Link
          href={buildHref(BASE, { estado: status })}
          aria-current={kind === "" ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm ${kind === "" ? "bg-fondo-suave font-semibold" : ""}`}
        >
          {statusFilters.ALL}
        </Link>
        {REQUEST_KINDS.map((value) => (
          <Link
            key={value}
            href={buildHref(BASE, { estado: status, tipo: value })}
            aria-current={kind === value ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm ${kind === value ? "bg-fondo-suave font-semibold" : ""}`}
          >
            {kindFilters[value]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
