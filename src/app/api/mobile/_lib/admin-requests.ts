import { revalidatePath } from "next/cache";
import { actorContext } from "@/app/_lib/actor";
import {
  decideRequestAs,
  getRequest,
  getRequestByTask,
  listRequests,
  REQUEST_KINDS,
  type REQUEST_STATUSES,
} from "@/modules/crm";
import { type Actor, canOperate } from "@/modules/identity";
import { getCurrentTerm, nextTermCode } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import {
  dots,
  field,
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

const path = "/admin/solicitudes",
  size = 25;
const idPattern = /^[a-z0-9-]{10,40}$/;
const allowed = (actor: Actor) => canOperate(actor) && actor.isAdmin;
function href(values: Record<string, string>) {
  const params = new URLSearchParams(Object.entries(values).filter(([, v]) => v));
  return params.size ? `${path}?${params}` : path;
}
type AdminRequest = NonNullable<Awaited<ReturnType<typeof getRequest>>>;

async function selectedRequest(id: string | null, task: string | null) {
  if (id && idPattern.test(id)) return getRequest(id);
  return task && idPattern.test(task) ? getRequestByTask(task) : null;
}

/** Qué va a pasar si se aprueba. */
function effectText(r: AdminRequest, nextTerm: string | null): string {
  const nombre = r.personName;
  if (r.kind === "LEAVE") return t("T-1004", { nombre });
  if (r.kind === "RESIGNATION") return t("T-1005", { nombre });
  if (r.kind === "EXCUSE") return t("T-2217", { nombre, detalle: r.detail });
  const [deja = "", entra = ""] = r.detail
    .split(" · ")
    .map((part) => part.replace(/^[^:]*:\s*/, ""));
  return t("T-1006", { nombre, término: nextTerm ?? "", deja, entra });
}

function decisionRows(
  r: AdminRequest,
  nextTerm: string | null,
  list: Record<string, string>,
): MobileRow[] {
  const [approve, reject] = tList("T-1001");
  const decide = (
    id: string,
    label: string,
    decision: "APPROVED" | "REJECTED",
    fields: MobileField[],
  ) => ({
    id,
    title: label,
    action: {
      id: "admin.request.decide",
      label,
      values: { requestId: r.id, ...list, decision },
      fields,
    },
  });
  return [
    textRow("effect", effectText(r, nextTerm)),
    ...(r.kind === "TRANSFER" && nextTerm
      ? [textRow("term", t("T-1014", { término: nextTerm }))]
      : []),
    decide(
      "approve",
      approve,
      "APPROVED",
      r.kind === "EXCUSE"
        ? [{ name: "reason", label: t("T-3596"), help: t("T-3597"), type: "multiline" }]
        : [],
    ),
    decide("reject", reject, "REJECTED", [field("reason", t("T-1002"), "multiline")]),
  ];
}

function selectedSection(
  r: AdminRequest,
  nextTerm: string | null,
  list: Record<string, string>,
): MobileSection {
  const [who, , detail, requestedAt, status, decided] = tList("T-998");
  const { reason, evidence } = r.payload;
  const rows = [
    link(`/admin/personas/${r.personId}`, who, r.personName),
    textRow("detail", detail, r.detail),
    textRow("date", requestedAt, formatDateTime(r.createdAt)),
    textRow("status", status, r.statusLabel),
  ];
  if (r.decidedByName)
    rows.push(
      textRow(
        "decided",
        decided,
        dots(r.decidedByName, r.decidedAt && formatDateTime(r.decidedAt)),
      ),
    );
  if (r.reason) rows.push(textRow("why", t("T-1002"), r.reason));
  if (typeof reason === "string") rows.push(textRow("reason", t("T-880"), reason));
  if (typeof evidence === "string" && evidence)
    rows.push(textRow("evidence", tList("T-2218")[2], evidence));
  if (r.status === "PENDING") rows.push(...decisionRows(r, nextTerm, list));
  else rows.push(textRow("finished", t("T-1007")));
  return { id: "selected", title: `${r.kindLabel} · ${r.personName}`, style: "feature", rows };
}

function filterSections(list: Record<string, string>): MobileSection[] {
  const [, kindTitle, , , statusTitle] = tList("T-998");
  const statuses = [
    "PENDING",
    "APPROVED",
    "REJECTED",
    "WITHDRAWN",
    "ALL",
  ] as const satisfies readonly [...typeof REQUEST_STATUSES, "ALL"];
  const labels = tLabels("T-999", statuses),
    kinds = tLabels("T-1057", REQUEST_KINDS);
  return [
    {
      id: "status",
      title: statusTitle,
      rows: statuses.map((s) => link(href({ ...list, estado: s, pagina: "" }), labels[s])),
    },
    {
      id: "kind",
      title: kindTitle,
      rows: [
        link(href({ ...list, tipo: "", pagina: "" }), labels.ALL),
        ...REQUEST_KINDS.map((k) => link(href({ ...list, tipo: k, pagina: "" }), kinds[k])),
      ],
    },
  ];
}

export async function adminRequests(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (!allowed(actor)) return null;
  const q = url.searchParams;
  const status = q.get("estado") || "PENDING",
    kind = q.get("tipo") ?? "",
    selectedId = q.get("solicitud"),
    task = q.get("tarea"),
    page = Math.max(1, Math.min(100000, Math.trunc(Number(q.get("pagina"))) || 1));
  const [requests, selected, term] = await Promise.all([
    listRequests({
      status: status === "ALL" ? undefined : status,
      kind: kind || undefined,
      page,
      pageSize: size,
    }),
    selectedRequest(selectedId, task),
    getCurrentTerm(),
  ]);
  if ((selectedId || task) && !selected) return null;
  const list = { estado: status, tipo: kind, pagina: page === 1 ? "" : String(page) };
  const pages = Math.max(1, Math.ceil(requests.total / size));
  const rows = requests.rows.map((r) => ({
    ...link(
      href({ ...list, solicitud: r.id }),
      r.personName,
      dots(r.kindLabel, r.detail, formatDateTime(r.createdAt), r.decidedByName),
    ),
    meta: r.statusLabel,
  }));
  return {
    title: t("T-997"),
    sections: [
      ...(selected ? [selectedSection(selected, term && nextTermCode(term.code), list)] : []),
      ...filterSections(list),
      {
        id: "list",
        title: t("T-257", { n: page, total: pages }),
        rows: [
          ...rowsOr(rows, t("T-1000")),
          ...pageLinks(page, pages, (n) => href({ ...list, pagina: String(n) })),
        ],
      },
    ],
    ...(selected ? { links: [{ id: "close", href: href(list), title: t("T-291") }] } : {}),
  };
}
export const adminRequestActions: Record<string, MobileCommand> = {
  "admin.request.decide": {
    path,
    async run(actor, v) {
      if (!allowed(actor)) throw new DomainError(t("T-412"));
      if (
        !v.requestId ||
        !idPattern.test(v.requestId) ||
        (v.decision !== "APPROVED" && v.decision !== "REJECTED")
      )
        throw new DomainError(t("T-4357"));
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
