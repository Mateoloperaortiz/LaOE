import { asc, eq, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { OWN_DATA_QUERY_LIMIT, ownDataCollections } from "@/shared/lib/own-data";
import {
  inventoryIncident,
  inventoryMovement,
  inventoryReservation,
  inventoryReservationLine,
} from "../schema";

/** Proyección propia para Mis datos: nunca incluye notas ni identificadores de otras personas. */
export async function collectOwnInventoryData(personId: string) {
  const db = getDb();
  const own = or(
    eq(inventoryReservation.requesterId, personId),
    eq(inventoryReservation.collectorId, personId),
  );
  const [rows, inventoryMovements, inventoryIncidents] = await Promise.all([
    db
      .select({
        id: inventoryReservation.id,
        requesterId: inventoryReservation.requesterId,
        collectorId: inventoryReservation.collectorId,
        scopeLabel: inventoryReservation.scopeLabel,
        startsAt: inventoryReservation.startsAt,
        endsAt: inventoryReservation.endsAt,
        status: inventoryReservation.status,
        itemId: inventoryReservationLine.itemId,
        quantity: inventoryReservationLine.quantity,
        returned: inventoryReservationLine.returned,
        lost: inventoryReservationLine.lost,
      })
      .from(inventoryReservation)
      .innerJoin(
        inventoryReservationLine,
        eq(inventoryReservationLine.reservationId, inventoryReservation.id),
      )
      .where(own)
      .orderBy(asc(inventoryReservation.id), asc(inventoryReservationLine.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: inventoryMovement.id,
        reservationId: inventoryMovement.reservationId,
        kind: inventoryMovement.kind,
        createdAt: inventoryMovement.createdAt,
      })
      .from(inventoryMovement)
      .innerJoin(inventoryReservation, eq(inventoryReservation.id, inventoryMovement.reservationId))
      .where(own)
      .orderBy(asc(inventoryMovement.id))
      .limit(OWN_DATA_QUERY_LIMIT),
    db
      .select({
        id: inventoryIncident.id,
        reservationId: inventoryIncident.reservationId,
        status: inventoryIncident.status,
        createdAt: inventoryIncident.createdAt,
        referredAt: inventoryIncident.referredAt,
      })
      .from(inventoryIncident)
      .innerJoin(inventoryReservation, eq(inventoryReservation.id, inventoryIncident.reservationId))
      .where(own)
      .orderBy(asc(inventoryIncident.id))
      .limit(OWN_DATA_QUERY_LIMIT),
  ]);
  // Una fila por material reservado permite declarar el corte sin truncar líneas anidadas en silencio.
  const inventoryReservations = rows.map(({ requesterId, collectorId, ...row }) => ({
    ...row,
    asRequester: requesterId === personId,
    asCollector: collectorId === personId,
  }));
  return ownDataCollections({ inventoryReservations, inventoryMovements, inventoryIncidents });
}
