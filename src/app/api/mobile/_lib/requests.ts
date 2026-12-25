import { createRequestAction, withdrawRequestAction } from "@/app/app/solicitudes/actions";
import { requestTypes } from "@/app/app/solicitudes/form-state";
import { requestOptions } from "@/app/app/solicitudes/options";
import type { RequestKind } from "@/modules/crm";
import type { Actor } from "@/modules/identity";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { nativeFormData } from "./form-fields";
import {
  lines,
  link,
  type MobileCommand,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  rowsOr,
  textRow,
} from "./model";

const base = "/app/solicitudes";
const details = {
  LEAVE: "T-882",
  TRANSFER: "T-883",
  RESIGNATION: "T-143",
  EXCUSE: "T-2221",
} as const;
type Options = Awaited<ReturnType<typeof requestOptions>>;

function fieldsFor(kind: RequestKind, options: Options): MobileField[] {
  const reason: MobileField = {
    name: "reason",
    label: t("T-880"),
    type: "multiline",
    help: t("T-1585"),
    required: true,
  };
  if (kind === "LEAVE")
    return [
      reason,
      { name: "until", label: t("T-881"), type: "date", required: true, help: t("T-1596") },
    ];
  if (kind === "EXCUSE") {
    const [occasion, cause, evidence] = tList("T-2218");
    return [
      {
        name: "occasionId",
        label: occasion,
        type: "select",
        required: true,
        options: options.occasionOptions.map((o) => ({ value: o.id, label: o.label })),
      },
      {
        name: "cause",
        label: cause,
        type: "select",
        required: true,
        options: options.causeOptions.map((o) => ({ value: o.code, label: o.label })),
      },
      { name: "lateSubmission", label: t("T-2336"), type: "checkbox" },
      reason,
      { name: "evidence", label: evidence, type: "text" },
    ];
  }
  if (kind === "TRANSFER") {
    const current = options.mine.committees.map((c) => ({
      value: c.committeeId,
      label: c.committeeName,
    }));
    const ids = new Set(current.map((c) => c.value));
    return [
      { name: "leaveCommitteeIds", label: t("T-884"), type: "multiselect", options: current },
      {
        name: "joinCommitteeIds",
        label: t("T-885"),
        type: "multiselect",
        options: options.committees
          .filter((c) => !ids.has(c.id))
          .map((c) => ({ value: c.id, label: c.name })),
      },
      reason,
    ];
  }
  const [gallery, contact] = tList("T-888");
  const consentFields: MobileField[] = options.policy.ready
    ? [
        { name: "memorialConsent", label: gallery, type: "checkbox" },
        { name: "contactConsent", label: contact, type: "checkbox" },
      ]
    : [];
  return [
    reason,
    ...consentFields,
    { name: "personalEmail", label: t("T-889"), type: "email" },
    { name: "confirm", label: t("T-890"), type: "checkbox", required: true },
  ];
}

function newRequestRows(
  kind: RequestKind | undefined,
  occasionId: string | null,
  options: Options,
): MobileRow[] {
  if (options.membership?.status !== "ACTIVE") return [textRow("status", t("T-892"))];
  const [leave, resign, transfer, excuse] = tList("T-139");
  const titles = { LEAVE: leave, TRANSFER: transfer, RESIGNATION: resign, EXCUSE: excuse };
  if (!kind)
    return Object.entries(requestTypes).map(([key, kind]) =>
      link(`${base}?tipo=${key}`, titles[kind], t(details[kind])),
    );
  const intro = textRow("request", titles[kind], t(details[kind]));
  if (
    kind !== "EXCUSE" &&
    options.requests.some((row) => row.kind === kind && row.status === "PENDING")
  ) {
    const [leave, resign, transfer, excuse] = tList("T-894");
    const names = { LEAVE: leave, RESIGNATION: resign, TRANSFER: transfer, EXCUSE: excuse };
    return [intro, textRow("pending", t("T-891", { tipo: names[kind] }))];
  }
  if (kind === "EXCUSE" && !options.occasionOptions.length)
    return [intro, textRow("empty", t("T-2224"))];
  const values: Record<string, string> = { kind };
  if (occasionId && options.occasionOptions.some((o) => o.id === occasionId))
    values.occasionId = occasionId;
  return [
    intro,
    ...(kind === "RESIGNATION" && !options.policy.ready ? [textRow("policy", t("T-1178"))] : []),
    {
      id: "apply",
      title: t("T-893"),
      action: {
        id: "request.create",
        label: t("T-893"),
        values,
        fields: fieldsFor(kind, options),
      },
    },
  ];
}

function requestRow(row: Options["requests"][number]): MobileRow {
  const { kindLabel: tipo, status, payload } = row;
  return {
    id: row.id,
    title: tipo,
    meta: `${row.statusLabel} · ${formatDateTime(row.createdAt)}`,
    detail: lines(
      row.detail,
      typeof payload.reason === "string" && payload.reason,
      status === "APPROVED" && t("T-141", { tipo }),
      status === "REJECTED" && t("T-142", { tipo, motivo: row.reason ?? "" }),
    ),
    action:
      status === "PENDING"
        ? { id: "request.withdraw", label: t("T-878"), values: { requestId: row.id } }
        : undefined,
  };
}

function doneText({ searchParams }: URL): string | null {
  if (searchParams.has("enviada")) return t("T-140");
  return searchParams.has("retirada") ? t("T-879") : null;
}

export async function requestsScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const slug = url.searchParams.get("tipo") ?? "",
    kind = Object.hasOwn(requestTypes, slug) ? requestTypes[slug] : undefined,
    done = doneText(url);
  const options = await requestOptions(actor.personId, kind);
  return {
    title: t("T-138"),
    subtitle: t("T-874"),
    sections: [
      ...(done ? [{ id: "result", rows: [textRow("success", done)] }] : []),
      {
        id: "new",
        title: t("T-1580"),
        rows: newRequestRows(kind, url.searchParams.get("ocasion"), options),
      },
      {
        id: "solicitudes",
        title: t("T-877"),
        rows: rowsOr(options.requests.map(requestRow), t("T-875")),
      },
    ],
  };
}

export const requestCommands: Record<string, MobileCommand> = {
  "request.create": {
    path: base,
    async run(_actor, values) {
      const data = nativeFormData(values, ["leaveCommitteeIds", "joinCommitteeIds"]);
      const state = await createRequestAction({}, data);
      if (!state.success)
        throw new DomainError(
          Object.values(state.fieldErrors ?? {})[0] ?? state.error ?? t("T-1588"),
        );
      return `${base}?enviada=1`;
    },
  },
  "request.withdraw": {
    path: base,
    async run(_actor, values) {
      const state = await withdrawRequestAction({}, nativeFormData(values, []));
      if (!state.success) throw new DomainError(state.error ?? t("T-1595"));
      return `${base}?retirada=1`;
    },
  },
};
