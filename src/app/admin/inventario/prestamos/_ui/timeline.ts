import { type InventoryReservationView, isLiveReservation } from "@/modules/inventory";
import { addDays, dateKeyIn } from "@/shared/lib/dates-pure";

// La línea de tiempo del inventario (ADR-191): una fila por material y una columna por día, con
// cada reserva como una barra. Las reservas que se cruzan en el mismo material bajan a otro carril,
// para que ninguna tape a otra. Solo cuentan las vivas: confirmadas y en préstamo.

export const TIMELINE_DAYS = 14;

export interface TimelineReservation
  extends Pick<
    InventoryReservationView,
    "id" | "status" | "overdue" | "startsAt" | "endsAt" | "scopeLabel" | "requesterName"
  > {
  lines: Array<Pick<InventoryReservationView["lines"][number], "itemId" | "itemName" | "quantity">>;
}

interface TimelineBar {
  reservationId: string;
  scopeLabel: string;
  requesterName: string;
  quantity: number;
  startsAt: Date;
  endsAt: Date;
  /** Columna donde empieza, contando desde 0. */
  start: number;
  /** Cuántas columnas ocupa, al menos una. */
  span: number;
  lane: number;
  tone: "success" | "info" | "error";
}

export interface TimelineRow {
  itemId: string;
  itemName: string;
  lanes: number;
  bars: TimelineBar[];
}

/** Los días de la ventana, desde `first`, como claves AAAA-MM-DD. */
export function timelineDays(first: string, count = TIMELINE_DAYS): string[] {
  return Array.from({ length: count }, (_, index) => addDays(first, index));
}

/** El último instante de la reserva cae en el día anterior a su fin cuando termina a medianoche. */
function lastDay(endsAt: Date, timeZone: string): string {
  return dateKeyIn(timeZone, new Date(endsAt.getTime() - 1));
}

type UnplacedBar = Omit<TimelineBar, "lane">;

/**
 * La barra de una reserva dentro de la ventana, o `null` si no la toca o no lleva el material.
 * `days` viene en orden ascendente: de eso dependen las dos búsquedas de abajo.
 */
function barFor(
  itemId: string,
  reservation: TimelineReservation,
  days: string[],
  timeZone: string,
  now: Date,
): UnplacedBar | null {
  const quantity = reservation.lines
    .filter((line) => line.itemId === itemId)
    .reduce((sum, line) => sum + line.quantity, 0);
  if (quantity === 0) return null;
  const out = reservation.status === "OUT";
  const startDay = dateKeyIn(timeZone, reservation.startsAt);
  // Un préstamo vencido sigue ocupando el material hasta hoy.
  const endDay = lastDay(out && reservation.endsAt < now ? now : reservation.endsAt, timeZone);
  const start = days.findIndex((day) => day >= startDay);
  const end = days.findLastIndex((day) => day <= endDay);
  if (start === -1 || end === -1) return null;
  return {
    reservationId: reservation.id,
    scopeLabel: reservation.scopeLabel,
    requesterName: reservation.requesterName,
    quantity,
    startsAt: reservation.startsAt,
    endsAt: reservation.endsAt,
    start,
    span: Math.max(1, end - start + 1),
    tone: out ? (reservation.overdue ? "error" : "info") : "success",
  };
}

/** Cada barra en el primer carril libre, de la que empieza antes y dura más a la que menos. */
function placeInLanes(bars: UnplacedBar[]): { lanes: number; bars: TimelineBar[] } {
  const laneEnds: number[] = [];
  const placed = bars
    .sort((a, b) => a.start - b.start || b.span - a.span)
    .map((bar) => {
      const free = laneEnds.findIndex((end) => end < bar.start);
      const lane = free === -1 ? laneEnds.length : free;
      laneEnds[lane] = bar.start + bar.span - 1;
      return { ...bar, lane };
    });
  return { lanes: Math.max(1, laneEnds.length), bars: placed };
}

export function buildTimeline(
  items: Array<{ id: string; name: string }>,
  reservations: TimelineReservation[],
  days: string[],
  timeZone: string,
  now = new Date(),
): TimelineRow[] {
  const live = reservations.filter(isLiveReservation);
  return items.map((item) => ({
    itemId: item.id,
    itemName: item.name,
    ...placeInLanes(live.flatMap((row) => barFor(item.id, row, days, timeZone, now) ?? [])),
  }));
}
