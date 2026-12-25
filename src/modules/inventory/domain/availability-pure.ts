import type { InventoryReservationView } from "./types";

/** El fin de lo que no tiene fecha de regreso: la última que admite `Date`. */
export const FOREVER = new Date(8640000000000000);

/** Los finales se procesan antes de los inicios: los intervalos son [inicio, fin). */
export function peakReserved(
  intervals: readonly { startsAt: Date; endsAt: Date; quantity: number }[],
  startsAt: Date,
  endsAt: Date,
): number {
  const events: { at: number; delta: number }[] = [];
  for (const row of intervals) {
    const start = Math.max(row.startsAt.getTime(), startsAt.getTime());
    const end = Math.min(row.endsAt.getTime(), endsAt.getTime());
    if (start < end && row.quantity > 0)
      events.push({ at: start, delta: row.quantity }, { at: end, delta: -row.quantity });
  }
  events.sort((a, b) => a.at - b.at || a.delta - b.delta);
  let used = 0;
  let peak = 0;
  for (const event of events) {
    used += event.delta;
    peak = Math.max(peak, used);
  }
  return peak;
}

export function outstanding(quantity: number, returned: number, lost: number): number {
  return quantity - returned - lost;
}

export type Period = { startsAt: Date; endsAt: Date };

/** Lo que una línea viva ocupa: un préstamo vencido sigue afuera hasta que lo devuelvan. */
export function allocationOf<Line extends { quantity: number; returned: number; lost: number }>(
  line: Line,
  reservation: Period & { status: string },
  now: Date,
) {
  const { status, startsAt, endsAt } = reservation;
  const out = status === "OUT";
  return {
    ...line,
    status,
    startsAt,
    endsAt: out && endsAt <= now ? FOREVER : endsAt,
    quantity: out ? outstanding(line.quantity, line.returned, line.lost) : line.quantity,
  };
}

export function overlaps(row: Period & { quantity: number }, window: Period): boolean {
  return row.quantity > 0 && row.startsAt < window.endsAt && row.endsAt > window.startsAt;
}

type ReservationAvailability = Pick<
  InventoryReservationView,
  "id" | "startsAt" | "endsAt" | "status"
>;
type LineAvailability = {
  id: string;
  reservationId: string;
  itemId: string;
  quantity: number;
  returned: number;
  lost: number;
};
type UnitAssignmentAvailability = {
  lineId: string;
  unitId: string;
  returnedAt: Date | null;
  lostAt: Date | null;
};
type ItemAvailability = {
  id: string;
  mode: "UNIT" | "QUANTITY";
  total: number;
  quarantined: number;
};
type UnitAvailability = { id: string; state: "AVAILABLE" | "QUARANTINED" | "LOST" };

/** Proyección de las reservas afectadas: informa el conflicto sin modificar lo confirmado. */
export function conflictedReservationIds(
  reservations: readonly ReservationAvailability[],
  lines: readonly LineAvailability[],
  assignments: readonly UnitAssignmentAvailability[],
  items: readonly ItemAvailability[],
  units: readonly UnitAvailability[],
  now: Date,
): Set<string> {
  const byReservation = new Map(reservations.map((row) => [row.id, row]));
  const byItem = new Map(items.map((row) => [row.id, row]));
  const byUnit = new Map(units.map((row) => [row.id, row]));
  const allocations = lines.flatMap((line) => {
    const reservation = byReservation.get(line.reservationId);
    return reservation?.status === "CONFIRMED" || reservation?.status === "OUT"
      ? [allocationOf(line, reservation, now)]
      : [];
  });
  const liveAssignments = assignments.filter((row) => !row.returnedAt && !row.lostAt);

  function hasItsUnits(reservation: ReservationAvailability, line: LineAvailability): boolean {
    const linesOut = new Set(
      allocations
        .filter(
          (row) => row.itemId === line.itemId && row.status === "OUT" && overlaps(row, reservation),
        )
        .map((row) => row.id),
    );
    const unitsOut = new Set(
      liveAssignments.filter((row) => linesOut.has(row.lineId)).map((row) => row.unitId),
    );
    const own = liveAssignments.filter((row) => row.lineId === line.id);
    return (
      own.length === line.quantity &&
      own.every(({ unitId }) => byUnit.get(unitId)?.state === "AVAILABLE" && !unitsOut.has(unitId))
    );
  }

  function isCovered(reservation: ReservationAvailability, line: LineAvailability): boolean {
    const item = byItem.get(line.itemId);
    if (!item) return false;
    const reserved = peakReserved(
      allocations.filter((row) => row.itemId === line.itemId),
      reservation.startsAt,
      reservation.endsAt,
    );
    if (reserved > item.total - item.quarantined) return false;
    return item.mode === "QUANTITY" || hasItsUnits(reservation, line);
  }

  return new Set(
    reservations
      .filter(
        (row) =>
          row.status === "CONFIRMED" &&
          row.endsAt > now &&
          lines.some((line) => line.reservationId === row.id && !isCovered(row, line)),
      )
      .map((row) => row.id),
  );
}
