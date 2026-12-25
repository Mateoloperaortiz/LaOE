import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import { type CalendarLayer, daysCovered } from "@/app/admin/_kit/calendar-grid";
import { listEditionsBetween } from "@/modules/events";
import { listReservations } from "@/modules/inventory";
import { dayKeyFor, listOccasionsBetween } from "@/modules/participation";
import {
  APPOINTMENT_KINDS,
  type BoardCalendarArea,
  listBoardEventsBetween,
} from "@/modules/people";
import { tLabels, tList } from "@/shared/copy";
import { formatTime } from "@/shared/lib/dates";
import { addDays, atHourIn } from "@/shared/lib/dates-pure";

const APP_TZ = "America/Bogota";
const OCCASION_LAYERS: CalendarLayer[] = ["ACTIVITY", "ASSEMBLY", "EDITION_SESSION"];

export type CalendarItem = {
  id: string;
  layer: CalendarLayer;
  title: string;
  time: string | null;
  href: string;
  days: string[];
  /** El área de una fecha de la junta, que le da su color. */
  area?: BoardCalendarArea;
  /** Para los cruces: solo lo que tiene hora. */
  span?: { startsAt: Date; endsAt: Date };
};

type Range = { from: Date; to: Date; days: string[] };

/** Los días que toca algo que termina en `end`, sin contar el día si termina justo a medianoche. */
const daysUntil = (start: Date, end: Date, days: string[]) =>
  daysCovered(
    dayKeyFor(start),
    dayKeyFor(new Date(Math.max(start.getTime(), end.getTime() - 1))),
    days,
  );

/** ADMIN y la junta ven toda ocasión; los demás, las asambleas y las de sus comités. */
async function occasionItems(roles: AdminAreaRoles, layers: CalendarLayer[], { from, to }: Range) {
  const seesAll = roles.isAdmin || roles.isBoard;
  const mine = new Set(roles.committees.map((item) => item.committee.id));
  return (await listOccasionsBetween(from, to))
    .filter((row) => layers.includes(row.kind))
    .filter(
      (row) =>
        seesAll ||
        row.kind === "ASSEMBLY" ||
        (row.committeeId !== null && mine.has(row.committeeId)),
    )
    .map((row) => ({
      id: row.id,
      layer: row.kind,
      title: row.title,
      time: formatTime(row.startsAt),
      href: `/admin/ocasiones/${row.id}`,
      days: [dayKeyFor(row.startsAt)],
      span: { startsAt: row.startsAt, endsAt: row.endsAt ?? row.startsAt },
    }));
}

async function editionItems({ from, to, days }: Range) {
  return (await listEditionsBetween(from, to)).map((row) => ({
    id: row.id,
    layer: "EDITION" as const,
    title: `${row.eventName} · ${row.name}`,
    time: null,
    href: `/admin/eventos/${row.eventId}/ediciones?editar=${row.id}`,
    days: daysCovered(dayKeyFor(row.startsAt), dayKeyFor(row.endsAt ?? row.startsAt), days),
  }));
}

/** Las reservas son de toda la OE: cualquiera ve quién reservó y para qué frente (ADR-150). */
async function reservationItems(roles: AdminAreaRoles, { from, to, days }: Range) {
  return (await listReservations(roles.actor.personId))
    .filter(
      (row) =>
        (row.status === "CONFIRMED" || row.status === "OUT") &&
        row.startsAt < to &&
        row.endsAt > from,
    )
    .map((row) => ({
      id: row.id,
      layer: "RESERVATION" as const,
      title: `${row.scopeLabel} · ${row.requesterName}`,
      time: formatTime(row.startsAt),
      href: roles.managesInventory
        ? `/admin/inventario/prestamos?reserva=${row.id}`
        : "/app/inventario",
      days: daysUntil(row.startsAt, row.endsAt, days),
    }));
}

async function boardItems({ from, to, days }: Range) {
  const seats = tLabels("T-444", APPOINTMENT_KINDS);
  const [wholeBoard] = tList("T-5121");
  return (await listBoardEventsBetween(from, to)).map((row) => ({
    id: row.id,
    layer: "BOARD" as const,
    title: `${row.title} · ${(row.area === "BOARD" ? wholeBoard : seats[row.area]) ?? ""}`,
    time: row.allDay ? null : formatTime(row.startsAt),
    // Lo que nació en la casa se edita en la casa; lo de Google, allá.
    href:
      row.origin === "GOOGLE" && row.googleHtmlLink
        ? row.googleHtmlLink
        : `/admin/calendario/junta?editar=${row.id}`,
    days: daysUntil(row.startsAt, row.endsAt, days),
    area: row.area,
    ...(row.allDay ? {} : { span: { startsAt: row.startsAt, endsAt: row.endsAt } }),
  }));
}

/** Lo que cae en los días visibles, de las capas prendidas y dentro del alcance del actor. */
export async function loadItems(
  roles: AdminAreaRoles,
  layers: CalendarLayer[],
  days: string[],
  { first, last }: { first: string; last: string },
): Promise<CalendarItem[]> {
  const range = {
    from: atHourIn(APP_TZ, first, 0),
    to: atHourIn(APP_TZ, addDays(last, 1), 0),
    days,
  };
  const items = await Promise.all([
    layers.some((layer) => OCCASION_LAYERS.includes(layer))
      ? occasionItems(roles, layers, range)
      : [],
    layers.includes("EDITION") ? editionItems(range) : [],
    layers.includes("RESERVATION") ? reservationItems(roles, range) : [],
    layers.includes("BOARD") ? boardItems(range) : [],
  ]);
  return items.flat();
}
