import { and, asc, eq, inArray, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireFound } from "@/db/rows";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  inventoryIncident,
  inventoryItem,
  inventoryReservation,
  inventoryReservationLine,
  inventoryReservationUnit,
  inventoryUnit,
} from "../schema";
import { getInventoryContext } from "./access";
import { conflictedReservationIds, outstanding } from "./availability-pure";
import {
  type InventoryIncidentView,
  type InventoryItemView,
  type InventoryReservationView,
  LIVE_RESERVATION_STATUSES,
} from "./types";

const unitView = ({ id, barcode, state }: typeof inventoryUnit.$inferSelect) => ({
  id,
  barcode,
  state,
});

export async function readCatalog(): Promise<InventoryItemView[]> {
  const db = getDb();
  const [items, units] = await Promise.all([
    db.select().from(inventoryItem).orderBy(asc(inventoryItem.name)),
    db.select().from(inventoryUnit).orderBy(asc(inventoryUnit.barcode)),
  ]);
  return items.map((item) => ({
    ...item,
    active: item.active === 1,
    units: units.filter((unit) => unit.itemId === item.id).map(unitView),
  }));
}

export async function listReservations(personId: string): Promise<InventoryReservationView[]> {
  const db = getDb();
  const access = await getInventoryContext(personId);
  const [reservations, lines, assignments, items, units] = await Promise.all([
    db.select().from(inventoryReservation).orderBy(asc(inventoryReservation.startsAt)),
    db.select().from(inventoryReservationLine),
    db.select().from(inventoryReservationUnit),
    db.select().from(inventoryItem),
    db.select().from(inventoryUnit),
  ]);
  const now = new Date();
  const conflicts = conflictedReservationIds(reservations, lines, assignments, items, units, now);
  return reservations.map((reservation) => ({
    ...reservation,
    canCancel:
      reservation.status === "CONFIRMED" &&
      (access.canManage || reservation.requesterId === personId),
    overdue: reservation.status === "OUT" && reservation.endsAt < now,
    conflicted: conflicts.has(reservation.id),
    lines: lines
      .filter((line) => line.reservationId === reservation.id)
      .map((line) => {
        const item = requireFound(items.find((entry) => entry.id === line.itemId));
        const ids = assignments
          .filter((entry) => entry.lineId === line.id && !entry.returnedAt && !entry.lostAt)
          .map((entry) => entry.unitId);
        return {
          id: line.id,
          itemId: line.itemId,
          itemName: item.name,
          barcode: item.barcode,
          mode: item.mode,
          quantity: line.quantity,
          returned: line.returned,
          outstanding: outstanding(line.quantity, line.returned, line.lost),
          units: units.filter((unit) => ids.includes(unit.id)).map(unitView),
        };
      }),
  }));
}

/**
 * Lo que una persona tiene vivo en el inventario, como quien reservó o quien recoge: lo lee «Hoy»
 * sin calcular permisos ni leer el semestre (ADR-191).
 */
export async function listMyLiveReservations(personId: string) {
  return getDb()
    .select({
      id: inventoryReservation.id,
      status: inventoryReservation.status,
      startsAt: inventoryReservation.startsAt,
      endsAt: inventoryReservation.endsAt,
      scopeLabel: inventoryReservation.scopeLabel,
      requesterId: inventoryReservation.requesterId,
      collectorId: inventoryReservation.collectorId,
    })
    .from(inventoryReservation)
    .where(
      and(
        inArray(inventoryReservation.status, LIVE_RESERVATION_STATUSES),
        or(
          eq(inventoryReservation.requesterId, personId),
          eq(inventoryReservation.collectorId, personId),
        ),
      ),
    )
    .orderBy(asc(inventoryReservation.startsAt));
}

function incidentView({
  incident,
  reservation,
}: {
  incident: typeof inventoryIncident.$inferSelect;
  reservation: typeof inventoryReservation.$inferSelect;
}): InventoryIncidentView {
  return {
    ...incident,
    personName: reservation.collectorName,
    scopeLabel: reservation.scopeLabel,
  };
}

export async function listIncidents(personId: string): Promise<InventoryIncidentView[]> {
  const access = await getInventoryContext(personId);
  if (!access.canOperate) throw new DomainError(t("T-4200"));
  const rows = await getDb()
    .select({ incident: inventoryIncident, reservation: inventoryReservation })
    .from(inventoryIncident)
    .innerJoin(inventoryReservation, eq(inventoryReservation.id, inventoryIncident.reservationId));
  return rows.map(incidentView);
}

/** La página de revisión exige ADMIN antes de esta lectura, como la Persona 360. */
export async function getIncidentForReview(
  incidentId: string,
  personId: string,
): Promise<InventoryIncidentView | null> {
  const [row] = await getDb()
    .select({ incident: inventoryIncident, reservation: inventoryReservation })
    .from(inventoryIncident)
    .innerJoin(inventoryReservation, eq(inventoryReservation.id, inventoryIncident.reservationId))
    .where(and(eq(inventoryIncident.id, incidentId), eq(inventoryIncident.personId, personId)));
  return row ? incidentView(row) : null;
}
