import "server-only";
import { parseDayKey, visibleDays } from "@/app/admin/_kit/calendar-grid";
import { spaceBookingsFor, spaceCatalogFor } from "@/modules/inventory";
import { reportedConflictsFor, weeklyScheduleConflicts } from "@/modules/participation";
import { todayKey } from "@/shared/lib/dates";
import { APP_TIME_ZONE, addDays, atHourIn } from "@/shared/lib/dates-pure";

/** Los cruces de la semana de una fecha, o de la actual: los que faltan por enviar y los enviados. */
export async function loadConflicts(personId: string, fecha: string | undefined) {
  const date = parseDayKey(fecha) ?? todayKey();
  const day = visibleDays("semana", date)[0] ?? date;
  const [pairs, reported] = await Promise.all([
    weeklyScheduleConflicts(personId, day),
    reportedConflictsFor(personId),
  ]);
  const known = new Set(reported.map((item) => item.pairKey));
  return { day, open: pairs.filter((pair) => !known.has(pair.pairKey)), reported };
}

/** Los espacios de la semana que empieza en `day` y las reservas de la persona. */
export async function loadSpaces(personId: string, day: string) {
  const [catalog, bookings] = await Promise.all([
    spaceCatalogFor(
      personId,
      atHourIn(APP_TIME_ZONE, day, 0),
      atHourIn(APP_TIME_ZONE, addDays(day, 7), 0),
    ),
    spaceBookingsFor(personId),
  ]);
  return {
    ...catalog,
    manager: Boolean(catalog.manager),
    bookings,
    offered: catalog.spaces.filter((space) => space.active),
    /** Sin espacios que manejar, pedir ni consultar. */
    empty: !catalog.manager && !catalog.sources.length && !bookings.length,
  };
}

type Booking = Awaited<ReturnType<typeof spaceBookingsFor>>[number];

/** Qué se puede hacer con una reserva: quien la pidió y quien maneja los espacios. */
export function bookingActions(booking: Booking, personId: string, manager: boolean) {
  const pending = !booking.release && booking.status === "PENDING";
  const approved = !booking.release && booking.status === "APPROVED";
  const own = booking.requesterId === personId;
  return {
    withdraw: own && pending,
    cancel: own && approved && booking.endsAt > new Date(),
    revoke: manager && approved,
    decide: manager && pending,
  };
}
