import { revalidatePath } from "next/cache";
import { actorContext } from "@/app/_lib/actor";
import { statusLabel } from "@/app/admin/inventario/_ui/estado";
import { type Actor, canOperate } from "@/modules/identity";
import {
  getInventoryContext,
  listReservations,
  readCatalog,
  recordIncidentAs,
} from "@/modules/inventory";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { DomainError } from "@/shared/lib/errors";
import type { DeliveryItem } from "@/shared/lib/mobile-delivery";
import { judgeActions, judgeScreen } from "./field-judge";
import { link, type MobileCommand, type MobileScreen, textRow } from "./model";

export const deliveryPath = "/admin/inventario/entregas";
const deliveryLink = (id: string) => `${deliveryPath}?reserva=${encodeURIComponent(id)}`;
export async function mayDeliver(actor: Actor) {
  return canOperate(actor) && (await getInventoryContext(actor.personId)).canOperate;
}
export function refreshInventory() {
  revalidatePath("/admin/inventario", "layout");
  revalidatePath("/admin/campo");
  revalidatePath("/app", "layout");
}

async function deliveries(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (!(await mayDeliver(actor))) return null;
  const reservations = await listReservations(actor.personId),
    id = url.searchParams.get("reserva");
  const selected = reservations.find((row) => row.id === id);
  const title = t("T-4301");
  if (!selected) {
    const operable = reservations.filter((r) => r.status === "CONFIRMED" || r.status === "OUT");
    return {
      title,
      subtitle: t("T-4382"),
      sections: [
        {
          id: "reservations",
          rows: operable.length
            ? operable.map((r) => ({
                ...link(
                  deliveryLink(r.id),
                  r.scopeLabel,
                  `${t("T-4324")} · ${r.collectorName} · ${formatDateTime(r.startsAt)}`,
                ),
                meta: statusLabel(r),
              }))
            : [textRow("empty", t("T-4321"))],
        },
      ],
    };
  }
  const screen: MobileScreen = {
    title,
    links: [{ id: "list", title: t("T-4407"), href: deliveryPath }],
    sections: [
      {
        id: "reservation",
        style: "feature",
        rows: [
          {
            id: selected.id,
            title: selected.scopeLabel,
            meta: statusLabel(selected),
            detail: [
              `${formatDateTime(selected.startsAt)} – ${formatDateTime(selected.endsAt)}`,
              `${t("T-4323")} · ${selected.requesterName}`,
              `${t("T-4324")} · ${selected.collectorName}`,
            ].join("\n"),
          },
        ],
      },
    ],
  };
  if (selected.status === "CONFIRMED" || selected.status === "OUT") {
    const catalog = await readCatalog();
    const places = new Map(
      catalog.map((item) => [item.id, [item.location, item.box].filter(Boolean).join(" · ")]),
    );
    const items = selected.lines.flatMap<DeliveryItem>((line) => {
      const item = { name: line.itemName, place: places.get(line.itemId) ?? "", lineId: line.id };
      return line.mode === "UNIT"
        ? line.units.map((u) => ({ ...item, code: u.barcode, unitId: u.id, quantity: 1 }))
        : [
            {
              ...item,
              code: line.barcode,
              unitId: null,
              quantity: selected.status === "OUT" ? line.outstanding : line.quantity,
            },
          ];
    });
    screen.delivery = {
      scope: actor.personId,
      id: selected.id,
      status: selected.status,
      collectorId: selected.collectorId,
      items,
    };
  }
  if (selected.status === "OUT" || selected.status === "RETURNED")
    screen.sections.push({
      id: "incident",
      rows: [
        {
          id: "incident",
          title: t("T-4381"),
          action: {
            id: "delivery.incident",
            label: t("T-4381"),
            values: { reservationId: selected.id },
            fields: [{ name: "note", label: t("T-4380"), type: "multiline", required: true }],
          },
        },
      ],
    });
  return screen;
}
export async function resolveFieldOperationScreen(
  actor: Actor,
  url: URL,
): Promise<MobileScreen | null> {
  if (url.pathname === deliveryPath) return deliveries(actor, url);
  const id = /^\/admin\/the-games\/([a-z0-9]{10,40})\/juez$/.exec(url.pathname)?.[1];
  return id ? judgeScreen(actor, id) : null;
}
export const fieldOperationActions: Record<string, MobileCommand> = {
  ...judgeActions,
  "delivery.incident": {
    path: deliveryPath,
    async run(actor, v) {
      if (!(await mayDeliver(actor))) throw new DomainError(t("T-412"));
      const reservationId = v.reservationId ?? "";
      await recordIncidentAs(await actorContext(actor), { reservationId, note: v.note ?? "" });
      refreshInventory();
      return deliveryLink(reservationId);
    },
  },
};
