import { createId } from "@paralleldrive/cuid2";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { refreshReservations } from "@/app/_lib/inventory-refresh";
import { outstandingText, statusLabel } from "@/app/admin/inventario/_ui/reservation-status";
import {
  getMemberInventory,
  type MemberLoan,
  type Reservation,
  withPendingLines,
} from "@/app/app/inventario/member-inventory";
import { inventoryRange } from "@/app/app/inventario/range";
import type { Actor } from "@/modules/identity";
import {
  cancelReservationAs,
  getInventoryContext,
  LOAN_PURPOSES,
  loanEnd,
  requestLoanApprovalAs,
  reserveAs,
} from "@/modules/inventory";
import { boardApprovalLabel, boardSeatLabel } from "@/modules/people";
import { namedOptions } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime, utcToBogotaInput } from "@/shared/lib/dates";
import { commandAt, invalid } from "./commands";
import { deliveryPath } from "./field-operations";
import {
  dots,
  filledSection,
  lines,
  link,
  type MobileAction,
  type MobileCommand,
  type MobileRow,
} from "./model";

const path = "/app/inventario";
function reservationRow(row: Reservation): MobileRow {
  const detail = [
    `${formatDateTime(row.startsAt)} · ${formatDateTime(row.endsAt)}`,
    `${t("T-4323")}: ${row.requesterName}`,
    `${t("T-4324")}: ${row.collectorName}`,
    ...row.lines.map((line) => `${line.quantity} × ${line.itemName}${outstandingText(row, line)}`),
  ].join("\n");
  return {
    id: row.id,
    title: row.scopeLabel,
    meta: statusLabel(row),
    detail,
  };
}
type MemberInventory = Awaited<ReturnType<typeof getMemberInventory>>;

function approvalDetail(row: MemberLoan["row"]): string {
  const purposes = tLabels("T-5220", LOAN_PURPOSES);
  const [, , , , , , , , , , starts, , minutes, record, late] = tList("T-5189");
  return lines(
    `${row.scopeLabel} · ${row.requesterName} · ${purposes[row.purpose]}`,
    `${row.eventStartsOn} – ${row.eventEndsOn}`,
    `${starts} · ${formatDateTime(row.startsAt)}`,
    `${tList("T-5194")[0]} · ${formatDateTime(loanEnd(row))}`,
    `${minutes} · ${row.minutes}`,
    row.supportingRecord && `${record} · ${row.supportingRecord}`,
    row.lateReason && `${late} · ${row.lateReason}`,
    ...row.lines.map((l) => `${l.quantity} × ${l.name}`),
    row.decidedAt &&
      dots(
        row.decidedByName,
        boardSeatLabel("VP_ADMIN", row.decidedAs),
        formatDateTime(row.decidedAt),
        row.decisionNote,
      ),
  );
}

/** Reservar lo que le queda a un aval aprobado y vigente. */
function reserveAction({ row, source, pending }: MemberLoan): MobileAction | undefined {
  if (!source || !pending.length) return undefined;
  return {
    id: "inventory.reserve",
    label: tList("T-5189")[16],
    values: {
      requestKey: createId(),
      approvalId: row.id,
      source: source.value,
      startsAt: utcToBogotaInput(row.startsAt),
      endsAt: utcToBogotaInput(row.endsAt),
      lines: JSON.stringify(pending.map((l) => ({ itemId: l.itemId, quantity: l.remaining }))),
    },
    fields: [
      {
        name: "collectorId",
        label: t("T-4316"),
        type: "select",
        options: [{ value: "", label: t("T-4317") }, ...namedOptions(source.delegates)],
      },
    ],
  };
}

function approvalRow(loan: MemberLoan): MobileRow {
  const { row } = loan;
  return {
    id: row.id,
    title: row.title,
    meta: boardApprovalLabel(row.status),
    detail: approvalDetail(row),
    action: reserveAction(loan),
  };
}

function ownSection(personId: string, mine: Reservation[]) {
  return {
    id: "own",
    title: t("T-4405"),
    rows: mine.map((row) => ({
      ...reservationRow(row),
      action:
        row.requesterId === personId && row.canCancel
          ? {
              id: "inventory.cancel",
              label: t("T-4325"),
              values: { reservationId: row.id },
              fields: [{ name: "reason", label: t("T-4326"), type: "text" as const }],
            }
          : undefined,
      ...(row.status === "OUT"
        ? { loanReminder: { personId, endsAt: row.endsAt.toISOString() } }
        : {}),
    })),
  };
}

/** Lo que el formulario de reserva necesita del rango elegido. */
function reservationForm(inventory: MemberInventory, canReserve: boolean) {
  return {
    kind: "inventory" as const,
    valid: !!inventory.range,
    startsAt: inventory.startsAt,
    endsAt: inventory.endsAt,
    items: inventory.items.map(({ id, name, location, box, available }) => ({
      id,
      name,
      location,
      box,
      available,
    })),
    sources: canReserve
      ? inventory.sources.map(({ value, label, macro, events }) => ({
          value,
          label,
          macro,
          events,
        }))
      : [],
    requestKey: createId(),
  };
}

export async function inventoryScreen(actor: Actor, url: URL) {
  if (url.pathname !== path) return null;
  const context = await getInventoryContext(actor.personId);
  const inventory = await getMemberInventory(
    actor.personId,
    context,
    url.searchParams.get("desde"),
    url.searchParams.get("hasta"),
  );
  const own = ownSection(actor.personId, inventory.mine);
  if (url.searchParams.get("devoluciones") === "1")
    return {
      title: own.title,
      sections: [
        own.rows.length ? own : { id: "own", rows: [{ id: "empty", title: t("T-5277") }] },
      ],
      links: [{ id: "inventory", href: path, title: t("T-4407") }],
    };
  const coordinationPath = "/app/coordinacion";
  const managementPath = "/admin/inventario";
  return {
    title: t("T-4300"),
    subtitle: t("T-4304"),
    sections: [
      ...(inventory.hasCard
        ? []
        : [
            {
              id: "card",
              title: t("T-4104"),
              rows: [link("/app/ajustes", t("T-4105"))],
            },
          ]),
      ...filledSection(
        "approvals",
        tList("T-5189")[0],
        (await withPendingLines(inventory)).map(approvalRow),
      ),
      {
        id: "calendar",
        title: t("T-4320"),
        rows: inventory.inRange.length
          ? inventory.inRange.map(reservationRow)
          : [{ id: "none", title: t("T-4321") }],
      },
      ...(own.rows.length ? [own] : []),
    ],
    links: [
      ...(own.rows.length ? [{ id: "own", href: `${path}?devoluciones=1`, title: own.title }] : []),
      { id: coordinationPath, title: tList("T-5196")[0], href: coordinationPath },
      ...(context.canManage
        ? [{ id: managementPath, title: t("T-4303"), href: managementPath }]
        : []),
      ...(context.canOperate ? [{ id: deliveryPath, title: t("T-4301"), href: deliveryPath }] : []),
    ],
    logistics: reservationForm(inventory, context.canReserve),
  };
}

function parseMaterial(values: Record<string, string>) {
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
    throw invalid();
  }
  const lines = z
    .array(z.object({ itemId: z.string().min(1).max(80), quantity: z.number().int().positive() }))
    .min(1)
    .max(100)
    .safeParse(raw);
  if (extra || !source.success || !range || !lines.success) throw invalid();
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
function refreshWithDesk() {
  refreshReservations();
  revalidatePath("/admin/mesa");
}
/** Un comando sobre el material elegido: vuelve a las mismas fechas. */
function materialCommand(
  run: (
    actor: Actor,
    material: ReturnType<typeof parseMaterial>,
    values: Record<string, string>,
  ) => Promise<unknown>,
): MobileCommand {
  return {
    path,
    async run(actor, values) {
      await run(actor, parseMaterial(values), values);
      refreshWithDesk();
      return rangePath(values);
    },
  };
}
export const inventoryActions: Record<string, MobileCommand> = {
  "inventory.cancel": commandAt(path, async (who, v) => {
    await cancelReservationAs(who, {
      reservationId: v.reservationId ?? "",
      reason: v.reason ?? "",
    });
    refreshWithDesk();
  }),
  "inventory.reserve": materialCommand(async (actor, material, v) =>
    reserveAs(await actorContext(actor), {
      ...material,
      approvalId: v.approvalId ?? "",
      requestKey: v.requestKey ?? "",
      collectorId: v.collectorId || undefined,
    }),
  ),
  "inventory.request": materialCommand(async (actor, material, v) => {
    const purpose = z.enum(LOAN_PURPOSES).safeParse(v.purpose);
    if (!purpose.success) throw invalid();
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
  }),
};
