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
import { link, type MobileCommand, type MobileRow, type MobileScreen, textRow } from "./model";

const path = "/admin/solicitudes",
  size = 25;
const idPattern = /^[a-z0-9-]{10,40}$/;
const allowed = (actor: Actor) => canOperate(actor) && actor.isAdmin;
function href(values: Record<string, string>) {
  const params = new URLSearchParams(Object.entries(values).filter(([, v]) => v));
  return params.size ? `${path}?${params}` : path;
}
export async function adminRequests(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (!allowed(actor)) return null;
  const q = url.searchParams;
  const status = q.get("estado") || "PENDING",
    kind = q.get("tipo") ?? "";
  const selectedId = q.get("solicitud"),
    task = q.get("tarea");
  const page = Math.max(1, Math.min(100000, Math.trunc(Number(q.get("pagina"))) || 1));
  const [requests, selected, term] = await Promise.all([
    listRequests({
      status: status === "ALL" ? undefined : status,
      kind: kind || undefined,
      page,
      pageSize: size,
    }),
    selectedId && idPattern.test(selectedId)
      ? getRequest(selectedId)
      : task && idPattern.test(task)
        ? getRequestByTask(task)
        : null,
    getCurrentTerm(),
  ]);
  if ((selectedId || task) && !selected) return null;
  const list = { estado: status, tipo: kind, pagina: page === 1 ? "" : String(page) };
  const [who, kindLabel, detailLabel, requestedAt, statusLabel, decided] = tList("T-998");
  const screen: MobileScreen = { title: t("T-997"), sections: [] };
  if (selected) {
    const r = selected;
    const next = term && nextTermCode(term.code);
    const explanation =
      r.kind === "LEAVE"
        ? t("T-1004", { nombre: r.personName })
        : r.kind === "RESIGNATION"
          ? t("T-1005", { nombre: r.personName })
          : r.kind === "EXCUSE"
            ? t("T-2217", { nombre: r.personName, detalle: r.detail })
            : t("T-1006", {
                nombre: r.personName,
                término: next ?? "",
                deja: r.detail.split(" · ")[0]?.replace(/^[^:]*:\s*/, "") ?? "",
                entra: r.detail.split(" · ")[1]?.replace(/^[^:]*:\s*/, "") ?? "",
              });
    const rows = [
      link(`/admin/personas/${r.personId}`, who ?? "", r.personName),
      textRow("detail", detailLabel ?? "", r.detail),
      textRow("date", requestedAt ?? "", formatDateTime(r.createdAt)),
      textRow("status", statusLabel ?? "", r.statusLabel),
    ];
    if (r.decidedByName)
      rows.push(
        textRow(
          "decided",
          decided ?? "",
          [r.decidedByName, r.decidedAt && formatDateTime(r.decidedAt)].filter(Boolean).join(" · "),
        ),
      );
    if (r.reason) rows.push(textRow("why", t("T-1002"), r.reason));
    if (typeof r.payload.reason === "string")
      rows.push(textRow("reason", t("T-880"), r.payload.reason));
    if (typeof r.payload.evidence === "string" && r.payload.evidence)
      rows.push(textRow("evidence", tList("T-2218")[2] ?? "", r.payload.evidence));
    if (r.status === "PENDING") {
      const [approve = "", reject = ""] = tList("T-1001");
      const values = { requestId: r.id, ...list };
      rows.push(textRow("effect", explanation));
      if (r.kind === "TRANSFER" && next) rows.push(textRow("term", t("T-1014", { término: next })));
      rows.push(
        {
          id: "approve",
          title: approve,
          action: {
            id: "admin.request.decide",
            label: approve,
            values: { ...values, decision: "APPROVED" },
            fields:
              r.kind === "EXCUSE"
                ? [{ name: "reason", label: t("T-3596"), help: t("T-3597"), type: "multiline" }]
                : [],
          },
        },
        {
          id: "reject",
          title: reject,
          action: {
            id: "admin.request.decide",
            label: reject,
            values: { ...values, decision: "REJECTED" },
            fields: [{ name: "reason", label: t("T-1002"), type: "multiline", required: true }],
          },
        },
      );
    } else rows.push(textRow("finished", t("T-1007")));
    screen.sections.push({
      id: "selected",
      title: `${r.kindLabel} · ${r.personName}`,
      style: "feature",
      rows,
    });
    screen.links = [{ id: "close", href: href(list), title: t("T-291") }];
  }
  const statuses = [
    "PENDING",
    "APPROVED",
    "REJECTED",
    "WITHDRAWN",
    "ALL",
  ] as const satisfies readonly [...typeof REQUEST_STATUSES, "ALL"];
  const labels = tLabels("T-999", statuses),
    kinds = tLabels("T-1057", REQUEST_KINDS);
  screen.sections.push(
    {
      id: "status",
      title: statusLabel,
      rows: statuses.map((s) => link(href({ ...list, estado: s, pagina: "" }), labels[s])),
    },
    {
      id: "kind",
      title: kindLabel,
      rows: [
        link(href({ ...list, tipo: "", pagina: "" }), labels.ALL),
        ...REQUEST_KINDS.map((k) => link(href({ ...list, tipo: k, pagina: "" }), kinds[k])),
      ],
    },
  );
  const pages = Math.max(1, Math.ceil(requests.total / size));
  const rows: MobileRow[] = requests.rows.map((r) => ({
    ...link(
      href({ ...list, solicitud: r.id }),
      r.personName,
      [r.kindLabel, r.detail, formatDateTime(r.createdAt), r.decidedByName]
        .filter(Boolean)
        .join(" · "),
    ),
    meta: r.statusLabel,
  }));
  if (!rows.length) rows.push(textRow("empty", t("T-1000")));
  const [older = "", newer = ""] = tList("T-258");
  if (page > 1)
    rows.push(link(href({ ...list, pagina: String(Math.min(pages, page - 1)) }), older));
  if (page < pages) rows.push(link(href({ ...list, pagina: String(page + 1) }), newer));
  screen.sections.push({ id: "list", title: t("T-257", { n: page, total: pages }), rows });
  return screen;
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
