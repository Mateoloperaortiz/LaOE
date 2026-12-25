import { revalidatePath } from "next/cache";
import { actorContext } from "@/app/_lib/actor";
import { approvalEffect } from "@/app/_lib/approval-effect";
import {
  decideRequestAs,
  getRequest,
  getRequestByTask,
  listRequests,
  REQUEST_KINDS,
  type REQUEST_STATUSES,
} from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { canParticipate } from "@/modules/people";
import { getCurrentTerm, nextTermCode } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { isRecordId } from "@/shared/lib/record-id";
import { denied, invalid } from "./commands";
import {
  actionRow,
  dots,
  field,
  filteredPath,
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  type MobileSection,
  pageLinks,
  rowsOr,
  textRow,
} from "./model";

const path = "/admin/solicitudes";
const size = 25;
const href = (values: Record<string, string>) => filteredPath(path, values);
const allowed = (actor: Actor) => canParticipate(actor.membershipStatus) && actor.isAdmin;
type AdminRequest = NonNullable<Awaited<ReturnType<typeof getRequest>>>;

async function selectedRequest(id: string | null, taskId: string | null) {
  if (id && isRecordId(id)) return getRequest(id);
  return taskId && isRecordId(taskId) ? getRequestByTask(taskId) : null;
}

function decisionRows(
  request: AdminRequest,
  nextTerm: string | null,
  filters: Record<string, string>,
): MobileRow[] {
  const [approve, reject] = tList("T-1001");
  const decide = (
    id: string,
    label: string,
    decision: "APPROVED" | "REJECTED",
    fields: MobileField[],
  ) =>
    actionRow(id, label, {
      id: "admin.request.decide",
      label,
      values: { requestId: request.id, ...filters, decision },
      fields,
    });
  return [
    textRow("effect", approvalEffect(request, nextTerm)),
    ...(request.kind === "TRANSFER" && nextTerm
      ? [textRow("term", t("T-1014", { término: nextTerm }))]
      : []),
    decide(
      "approve",
      approve,
      "APPROVED",
      request.kind === "EXCUSE"
        ? [{ name: "reason", label: t("T-3596"), help: t("T-3597"), type: "multiline" }]
        : [],
    ),
    decide("reject", reject, "REJECTED", [field("reason", t("T-1002"), "multiline")]),
  ];
}

function selectedSection(
  request: AdminRequest,
  nextTerm: string | null,
  filters: Record<string, string>,
): MobileSection {
  const [who, , detail, requestedAt, status, decided] = tList("T-998");
  const { reason, evidence } = request.payload;
  const rows = [
    link(`/admin/personas/${request.personId}`, who, request.personName),
    textRow("detail", detail, request.detail),
    textRow("date", requestedAt, formatDateTime(request.createdAt)),
    textRow("status", status, request.statusLabel),
  ];
  if (request.decidedByName)
    rows.push(
      textRow(
        "decided",
        decided,
        dots(request.decidedByName, request.decidedAt && formatDateTime(request.decidedAt)),
      ),
    );
  if (request.reason) rows.push(textRow("why", t("T-1002"), request.reason));
  if (typeof reason === "string") rows.push(textRow("reason", t("T-880"), reason));
  if (typeof evidence === "string" && evidence)
    rows.push(textRow("evidence", tList("T-2218")[2], evidence));
  if (request.status === "PENDING") rows.push(...decisionRows(request, nextTerm, filters));
  else rows.push(textRow("finished", t("T-1007")));
  return {
    id: "selected",
    title: `${request.kindLabel} · ${request.personName}`,
    style: "feature",
    rows,
  };
}

function filterSections(filters: Record<string, string>): MobileSection[] {
  const [, kindTitle, , , statusTitle] = tList("T-998");
  const statuses = [
    "PENDING",
    "APPROVED",
    "REJECTED",
    "WITHDRAWN",
    "ALL",
  ] as const satisfies readonly [...typeof REQUEST_STATUSES, "ALL"];
  const labels = tLabels("T-999", statuses);
  const kinds = tLabels("T-1057", REQUEST_KINDS);
  return [
    {
      id: "status",
      title: statusTitle,
      rows: statuses.map((s) => link(href({ ...filters, estado: s, pagina: "" }), labels[s])),
    },
    {
      id: "kind",
      title: kindTitle,
      rows: [
        link(href({ ...filters, tipo: "", pagina: "" }), labels.ALL),
        ...REQUEST_KINDS.map((k) => link(href({ ...filters, tipo: k, pagina: "" }), kinds[k])),
      ],
    },
  ];
}

export async function adminRequests(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (!allowed(actor)) return null;
  const params = url.searchParams;
  const status = params.get("estado") || "PENDING";
  const kind = params.get("tipo") ?? "";
  const selectedId = params.get("solicitud");
  const taskId = params.get("tarea");
  const page = Math.max(1, Math.min(100000, Math.trunc(Number(params.get("pagina"))) || 1));
  const [requests, selected, term] = await Promise.all([
    listRequests({
      status: status === "ALL" ? undefined : status,
      kind: kind || undefined,
      page,
      pageSize: size,
    }),
    selectedRequest(selectedId, taskId),
    getCurrentTerm(),
  ]);
  if ((selectedId || taskId) && !selected) return null;
  const filters = { estado: status, tipo: kind, pagina: page === 1 ? "" : String(page) };
  const pages = Math.max(1, Math.ceil(requests.total / size));
  const rows = requests.rows.map((request) => ({
    ...link(
      href({ ...filters, solicitud: request.id }),
      request.personName,
      dots(
        request.kindLabel,
        request.detail,
        formatDateTime(request.createdAt),
        request.decidedByName,
      ),
    ),
    meta: request.statusLabel,
  }));
  return {
    title: t("T-997"),
    sections: [
      ...(selected ? [selectedSection(selected, term && nextTermCode(term.code), filters)] : []),
      ...filterSections(filters),
      {
        id: "list",
        title: t("T-257", { n: page, total: pages }),
        rows: [
          ...rowsOr(rows, t("T-1000")),
          ...pageLinks(page, pages, (n) => href({ ...filters, pagina: String(n) })),
        ],
      },
    ],
    ...(selected ? { links: [{ id: "close", href: href(filters), title: t("T-291") }] } : {}),
  };
}
export const adminRequestActions: Record<string, MobileCommand> = {
  "admin.request.decide": {
    path,
    async run(actor, v) {
      if (!allowed(actor)) throw denied();
      if (
        !v.requestId ||
        !isRecordId(v.requestId) ||
        (v.decision !== "APPROVED" && v.decision !== "REJECTED")
      )
        throw invalid();
      await decideRequestAs(await actorContext(actor), v.requestId, {
        decision: v.decision,
        reason: v.reason?.trim() || undefined,
      });
      revalidatePath(path);
      revalidatePath("/admin/personas");
      return href({
        solicitud: v.requestId,
        estado: v.estado ?? "PENDING",
        tipo: v.tipo ?? "",
        pagina: v.pagina ?? "",
      });
    },
  },
};
