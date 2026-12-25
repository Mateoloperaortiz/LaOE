import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { type SearchParams, single } from "@/app/_lib/search";
import {
  getRequest,
  getRequestByTask,
  listRequests,
  REQUEST_KINDS,
  REQUEST_STATUSES,
} from "@/modules/crm";
import { requireAdminActor } from "@/modules/identity";
import { getCurrentTerm, nextTermCode } from "@/modules/terms";
import { Pagination } from "@/shared/admin-kit";
import { t, tLabels, tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { DoneNotice, ErrorNotice } from "@/shared/ui/Notice";
import { PanelSolicitud } from "./_ui/PanelSolicitud";
import { RequestsTable } from "./_ui/RequestsTable";

// Bandeja de solicitudes (06-mapa-del-sitio.md, ADR-037): filtros por estado y tipo y el panel de
// decisión por URL (?solicitud=<id>, o ?tarea=<id> desde la tarea).

export const metadata: Metadata = { title: t("T-997") };

const PAGE_SIZE = 25;
const ID = /^[a-z0-9-]{10,40}$/;

function buildHref(params: Record<string, string>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      query.set(key, value);
    }
  }
  const text = query.toString();
  return text ? `/admin/solicitudes?${text}` : "/admin/solicitudes";
}

/** La primera página va sin parámetro. */
function pageParam(page: number): string {
  return page > 1 ? String(page) : "";
}

/** La solicitud que abre la URL: por su id o por el de su tarea. */
function openRequest(solicitudId: string, tareaId: string) {
  if (ID.test(solicitudId)) return getRequest(solicitudId);
  return ID.test(tareaId) ? getRequestByTask(tareaId) : null;
}

export default async function Page({ searchParams }: PageProps<"/admin/solicitudes">) {
  await requireAdminActor("/admin/solicitudes");
  const search: SearchParams = await searchParams;
  const estado = single(search.estado) || "PENDING";
  const tipo = single(search.tipo);
  const page = Math.max(1, Number.parseInt(single(search.pagina) || "1", 10) || 1);
  const solicitudId = single(search.solicitud);
  const tareaId = single(search.tarea);
  const error = single(search.error);
  const decidida = single(search.decidida);
  const [result, selected, term] = await Promise.all([
    listRequests({
      status: estado === "ALL" ? undefined : estado,
      kind: tipo || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    openRequest(solicitudId, tareaId),
    getCurrentTerm(),
  ]);
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  if ((solicitudId || tareaId) && !selected) notFound();
  if (page > totalPages) {
    redirect(
      buildHref({
        estado,
        tipo,
        pagina: pageParam(totalPages),
        solicitud: solicitudId,
        tarea: tareaId,
      }),
    );
  }
  const listParams = { estado, tipo, pagina: pageParam(page) };
  const decidedLabel = decidida
    ? t("T-1008", { estado: tList("T-876")[decidida === "APPROVED" ? 1 : 2].toLowerCase() })
    : null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-display-lg">{t("T-997")}</h1>
      <DoneNotice look="box">{decidedLabel}</DoneNotice>
      <ErrorNotice look="box">{error && !selected ? error : null}</ErrorNotice>
      <RequestFilters estado={estado} tipo={tipo} />
      {result.rows.length === 0 ? (
        <p className="text-tinta-suave">{t("T-1000")}</p>
      ) : (
        <RequestsTable
          rows={result.rows}
          hrefFor={(solicitud) => buildHref({ ...listParams, solicitud })}
        />
      )}
      <Pagination
        page={page}
        totalPages={totalPages}
        hrefFor={(target) => buildHref({ ...listParams, pagina: String(target) })}
      />
      {selected ? (
        <PanelSolicitud
          request={selected}
          closeHref={buildHref(listParams)}
          returnTo={buildHref({ ...listParams, solicitud: selected.id })}
          error={error}
          nextTermCode={term ? nextTermCode(term.code) : null}
        />
      ) : null}
    </div>
  );
}

function RequestFilters({ estado, tipo }: { estado: string; tipo: string }) {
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
            href={buildHref({ estado: value, tipo })}
            aria-current={estado === value ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${estado === value ? "bg-oe-navy text-oe-paper" : "bg-fondo-suave"}`}
          >
            {statusFilters[value]}
          </Link>
        ))}
      </nav>
      <nav aria-label={columns[1]} className="flex flex-wrap gap-2">
        <Link
          href={buildHref({ estado })}
          aria-current={tipo === "" ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm ${tipo === "" ? "bg-fondo-suave font-semibold" : ""}`}
        >
          {tList("T-999")[4]}
        </Link>
        {REQUEST_KINDS.map((value) => (
          <Link
            key={value}
            href={buildHref({ estado, tipo: value })}
            aria-current={tipo === value ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm ${tipo === value ? "bg-fondo-suave font-semibold" : ""}`}
          >
            {kindFilters[value]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
