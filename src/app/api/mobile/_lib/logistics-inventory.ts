import { createId } from "@paralleldrive/cuid2";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { statusLabel } from "@/app/admin/inventario/_ui/estado";
import { getMemberInventory, type Reservation } from "@/app/app/inventario/member-inventory";
import { inventoryRange } from "@/app/app/inventario/range";
import type { Actor } from "@/modules/identity";
import {
  cancelReservationAs,
  getInventoryContext,
  LOAN_PURPOSES,
  remainingLoanLines,
  requestLoanApprovalAs,
  reserveAs,
} from "@/modules/inventory";
import { APPOINTMENT_KINDS, boardApprovalLabel } from "@/modules/people";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import { deliveryPath } from "./field-operations";
import { dots, lines, link, type MobileAction, type MobileCommand, type MobileRow } from "./model";

const path = "/app/inventario";
function reservation(row: Reservation, own: boolean): MobileRow {
  const detail = [
    `${formatDateTime(row.startsAt)} · ${formatDateTime(row.endsAt)}`,
    `${t("T-4323")}: ${row.requesterName}`,
    `${t("T-4324")}: ${row.collectorName}`,
    ...row.lines.map(
      (line) =>
        line.quantity +
        " × " +
        line.itemName +
        (row.status === "OUT" && line.outstanding > 0
          ? ` · ${t("T-4377")}: ${line.outstanding}`
          : ""),
    ),
  ].join("\n");
  return {
    id: row.id,
    title: row.scopeLabel,
    meta: statusLabel(row),
    detail,
    action:
      own && row.canCancel
        ? {
            id: "inventory.cancel",
            label: t("T-4325"),
            values: { reservationId: row.id },
            fields: [{ name: "reason", label: t("T-4326"), type: "text" }],
          }
        : undefined,
  };
}
type MemberInventory = Awaited<ReturnType<typeof getMemberInventory>>;
type Approval = MemberInventory["ownApprovals"][number];
type Source = MemberInventory["sources"][number];

function approvalDetail(row: Approval): string {
  const seats = tLabels("T-444", APPOINTMENT_KINDS),
    purposes = tLabels("T-5220", LOAN_PURPOSES);
  const [, , , , , , , , , , starts, , minutes, record, late] = tList("T-5189");
  // Un préstamo de evento termina a medianoche: se muestra el último día y no el siguiente.
  const endsAt = new Date(row.endsAt.getTime() - (row.purpose === "OTHER" ? 0 : 1));
  return lines(
    `${row.scopeLabel} · ${row.requesterName} · ${purposes[row.purpose]}`,
    `${row.eventStartsOn} – ${row.eventEndsOn}`,
    `${starts} · ${formatDateTime(row.startsAt)}`,
    `${tList("T-5194")[0]} · ${formatDateTime(endsAt)}`,
    `${minutes} · ${row.minutes}`,
    row.supportingRecord && `${record} · ${row.supportingRecord}`,
    row.lateReason && `${late} · ${row.lateReason}`,
    ...row.lines.map((l) => `${l.quantity} × ${l.name}`),
    row.decidedAt &&
      dots(
        row.decidedByName,
        row.decidedAs === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_ADMIN,
        formatDateTime(row.decidedAt),
        row.decisionNote,
      ),
  );
}

/** Reservar lo que le queda a un aval aprobado y vigente. */
async function reserveAction(
  row: Approval,
  source: Source | undefined,
): Promise<MobileAction | undefined> {
  if (row.status !== "APPROVED" || !source || row.endsAt <= new Date()) return undefined;
  const remaining = (await remainingLoanLines(row)).filter((l) => l.remaining > 0);
  if (!remaining.length) return undefined;
  return {
    id: "inventory.reserve",
    label: tList("T-5189")[16],
    values: {
      requestKey: createId(),
      approvalId: row.id,
      source: source.value,
      startsAt: utcToBogotaInput(row.startsAt),
      endsAt: utcToBogotaInput(row.endsAt),
      lines: JSON.stringify(remaining.map((l) => ({ itemId: l.itemId, quantity: l.remaining }))),
    },
    fields: [
      {
        name: "collectorId",
        label: t("T-4316"),
        type: "select",
        options: [
          { value: "", label: t("T-4317") },
          ...source.delegates.map(({ id, name }) => ({ value: id, label: name })),
        ],
      },
    ],
  };
}

async function approvalRow(row: Approval, sources: Source[]): Promise<MobileRow> {
  const source = sources.find((s) => s.value === `${row.sourceKind}:${row.sourceId}`);
  return {
    id: row.id,
    title: row.title,
    meta: boardApprovalLabel(row.status),
    detail: approvalDetail(row),
    action: await reserveAction(row, source),
  };
}

export async function inventoryScreen(actor: Actor, url: URL) {
  if (url.pathname !== path) return null;
  const context = await getInventoryContext(actor.personId);
  const d = await getMemberInventory(
    actor.personId,
    context,
    url.searchParams.get("desde"),
    url.searchParams.get("hasta"),
  );
  const own = {
    id: "own",
    title: t("T-4405"),
    rows: d.mine.map((row) => ({
      ...reservation(row, row.requesterId === actor.personId),
      ...(row.status === "OUT"
        ? { loanReminder: { personId: actor.personId, endsAt: row.endsAt.toISOString() } }
        : {}),
    })),
  };
  if (url.searchParams.get("devoluciones") === "1")
    return {
      title: own.title,
      sections: [
        own.rows.length ? own : { id: "own", rows: [{ id: "empty", title: t("T-5277") }] },
      ],
      links: [{ id: "inventory", href: path, title: t("T-4407") }],
    };
  const coordination = "/app/coordinacion",
    manage = "/admin/inventario";
  return {
    title: t("T-4300"),
    subtitle: t("T-4304"),
    sections: [
      ...(d.hasCard
        ? []
        : [
            {
              id: "card",
              title: t("T-4104"),
              rows: [link("/app/ajustes", t("T-4105"))],
            },
          ]),
      ...(d.ownApprovals.length
        ? [
            {
              id: "approvals",
              title: tList("T-5189")[0],
              rows: await Promise.all(d.ownApprovals.map((row) => approvalRow(row, d.sources))),
            },
          ]
        : []),
      {
        id: "calendar",
        title: t("T-4320"),
        rows: d.inRange.length
          ? d.inRange.map((r) => reservation(r, false))
          : [{ id: "none", title: t("T-4321") }],
      },
      ...(own.rows.length ? [own] : []),
    ],
    links: [
      ...(own.rows.length ? [{ id: "own", href: `${path}?devoluciones=1`, title: own.title }] : []),
      { id: coordination, title: tList("T-5196")[0], href: coordination },
      ...(context.canManage ? [{ id: manage, title: t("T-4303"), href: manage }] : []),
      ...(context.canOperate ? [{ id: deliveryPath, title: t("T-4301"), href: deliveryPath }] : []),
    ],
    logistics: {
      kind: "inventory" as const,
      valid: !!d.range,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      items: d.items.map(({ id, name, location, box, available }) => ({
        id,
        name,
        location,
        box,
        available,
      })),
      sources: context.canReserve
        ? d.sources.map(({ value, label, macro, events }) => ({ value, label, macro, events }))
        : [],
      requestKey: createId(),
    },
  };
}

function materialInputs(values: Record<string, string>) {
  const [kind, id, extra] = (values.source ?? "").split(":");
  const source = z
    .object({
      sourceKind: z.enum(["COMMITTEE_ASSIGNMENT", "MACROEVENT_APPOINTMENT"]),
      sourceId: z.string().min(1).max(80),
    })
    .safeParse({ sourceKind: kind, sourceId: id });
  const range = inventoryRange(values.startsAt ?? "", values.endsAt ?? "");
  let raw: unknown;
  try {
    raw = JSON.parse(values.lines ?? "");
  } catch {
    throw new DomainError(t("T-4357"));
  }
  const lines = z
    .array(z.object({ itemId: z.string().min(1).max(80), quantity: z.number().int().positive() }))
    .min(1)
    .max(100)
    .safeParse(raw);
  if (extra || !source.success || !range || !lines.success) throw new DomainError(t("T-4357"));
  return {
    ...source.data,
    startsAt: range.start.toISOString(),
    endsAt: range.end.toISOString(),
    lines: lines.data,
  };
}
function rangePath(v: Record<string, string>) {
  return `${path}?${new URLSearchParams({ desde: v.startsAt ?? "", hasta: v.endsAt ?? "" })}`;
}
function refreshReservations() {
  revalidatePath("/app", "layout");
  revalidatePath("/admin/inventario", "layout");
  revalidatePath("/admin/calendario");
  revalidatePath("/admin/mesa");
}
export const inventoryActions: Record<string, MobileCommand> = {
  "inventory.cancel": {
    path,
    async run(actor, v) {
      await cancelReservationAs(await actorContext(actor), {
        reservationId: v.reservationId ?? "",
        reason: v.reason ?? "",
      });
      refreshReservations();
      return path;
    },
  },
  "inventory.reserve": {
    path,
    async run(actor, v) {
      const material = materialInputs(v);
      await reserveAs(await actorContext(actor), {
        ...material,
        approvalId: v.approvalId ?? "",
        requestKey: v.requestKey ?? "",
        collectorId: v.collectorId || undefined,
      });
      refreshReservations();
      return rangePath(v);
    },
  },
  "inventory.request": {
    path,
    async run(actor, v) {
      const material = materialInputs(v);
      const purpose = z.enum(LOAN_PURPOSES).safeParse(v.purpose);
      if (!purpose.success) throw new DomainError(t("T-4357"));
      await requestLoanApprovalAs(await actorContext(actor), {
        ...material,
        id: v.requestKey ?? "",
        purpose: purpose.data,
        title: v.title ?? "",
        returnAt: material.endsAt,
        eventStartsOn: v.eventStartsOn ?? "",
        eventEndsOn: v.eventEndsOn ?? "",
        eventApprovalId: v.eventApprovalId ?? "",
        minutes: v.minutes ?? "",
        supportingRecord: v.supportingRecord ?? "",
        lateReason: v.lateReason ?? "",
      });
      refreshReservations();
      return rangePath(v);
    },
  },
};
