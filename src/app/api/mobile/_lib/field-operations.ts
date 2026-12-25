import { actorContext } from "@/app/_lib/actor";
import { refreshDeliveries } from "@/app/_lib/inventory-refresh";
import { statusLabel } from "@/app/_ui/reservation-status";
import type { Actor } from "@/modules/identity";
import {
  getInventoryContext,
  isLiveReservation,
  listReservations,
  readCatalog,
  recordIncidentAs,
} from "@/modules/inventory";
import { canParticipate } from "@/modules/people";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import type { DeliveryItem } from "@/shared/lib/mobile-delivery";
import { denied } from "./commands";
import { judgeActions, judgeScreen } from "./field-judge";
import {
  actionRow,
  dots,
  field,
  link,
  type MobileCommand,
  type MobileRow,
  type MobileScreen,
  rowsOr,
} from "./model";

export const deliveryPath = "/admin/inventario/entregas";
const deliveryLink = (id: string) => `${deliveryPath}?reserva=${encodeURIComponent(id)}`;
export async function mayDeliver(actor: Actor) {
  return (
    canParticipate(actor.membershipStatus) && (await getInventoryContext(actor.personId)).canOperate
  );
}

type Reservation = Awaited<ReturnType<typeof listReservations>>[number];

function deliveryRow(r: Reservation): MobileRow {
  const detail = `${t("T-4324")} · ${r.collectorName} · ${formatDateTime(r.startsAt)}`;
  return { ...link(deliveryLink(r.id), r.scopeLabel, detail), meta: statusLabel(r) };
}

/** Lo que se entrega o se recibe, unidad por unidad si el material lleva código propio. */
async function deliveryItems({ lines, status }: Reservation): Promise<DeliveryItem[]> {
  const catalog = await readCatalog();
  const places = new Map(catalog.map((item) => [item.id, dots(item.location, item.box)]));
  return lines.flatMap<DeliveryItem>((line) => {
    const item = { name: line.itemName, place: places.get(line.itemId) ?? "", lineId: line.id };
    if (line.mode === "UNIT")
      return line.units.map((u) => ({ ...item, code: u.barcode, unitId: u.id, quantity: 1 }));
    const quantity = status === "OUT" ? line.outstanding : line.quantity;
    return [{ ...item, code: line.barcode, unitId: null, quantity }];
  });
}

async function deliveriesScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  if (!(await mayDeliver(actor))) return null;
  const reservations = await listReservations(actor.personId);
  const id = url.searchParams.get("reserva");
  const selected = reservations.find((row) => row.id === id);
  const title = t("T-4301");
  if (!selected) {
    const operable = reservations.filter(isLiveReservation);
    return {
      title,
      subtitle: t("T-4382"),
      sections: [{ id: "reservations", rows: rowsOr(operable.map(deliveryRow), t("T-4321")) }],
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
  if (isLiveReservation(selected)) {
    screen.delivery = {
      scope: actor.personId,
      id: selected.id,
      status: selected.status,
      collectorId: selected.collectorId,
      items: await deliveryItems(selected),
    };
  }
  if (selected.status === "OUT" || selected.status === "RETURNED")
    screen.sections.push({
      id: "incident",
      rows: [
        actionRow("incident", t("T-4381"), {
          id: "delivery.incident",
          label: t("T-4381"),
          values: { reservationId: selected.id },
          fields: [field("note", t("T-4380"), "multiline")],
        }),
      ],
    });
  return screen;
}
export async function resolveFieldOperationScreen(
  actor: Actor,
  url: URL,
): Promise<MobileScreen | null> {
  if (url.pathname === deliveryPath) return deliveriesScreen(actor, url);
  const id = /^\/admin\/the-games\/([a-z0-9]{10,40})\/juez$/.exec(url.pathname)?.[1];
  return id ? judgeScreen(actor, id) : null;
}
export const fieldOperationActions: Record<string, MobileCommand> = {
  ...judgeActions,
  "delivery.incident": {
    path: deliveryPath,
    async run(actor, v) {
      if (!(await mayDeliver(actor))) throw denied();
      const reservationId = v.reservationId ?? "";
      await recordIncidentAs(await actorContext(actor), { reservationId, note: v.note ?? "" });
      refreshDeliveries();
      return deliveryLink(reservationId);
    },
  },
};
