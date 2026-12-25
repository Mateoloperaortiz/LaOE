// La cuadrícula del Calendario de la Operación (ADR-169): semanas de lunes a domingo y meses de
// seis semanas, en días "AAAA-MM-DD" de la hora de la OE. Lógica pura, para probarla sin base.

import { addDays, addMonths, calendarOverlap, mondayOf } from "@/shared/lib/dates-pure";

export type CalendarView = "semana" | "mes";

export const CALENDAR_LAYERS = [
  "ACTIVITY",
  "ASSEMBLY",
  "EDITION_SESSION",
  "EDITION",
  "RESERVATION",
  "BOARD",
] as const;
export type CalendarLayer = (typeof CALENDAR_LAYERS)[number];

/** Los 7 días de la semana del día, de lunes a domingo. */
export function weekDays(day: string): string[] {
  const start = mondayOf(day);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

/** Los 42 días de la vista de mes: seis semanas desde el lunes de la semana del primero. */
export function monthDays(day: string): string[] {
  const start = mondayOf(`${day.slice(0, 7)}-01`);
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

/** El primer día del mes anterior o siguiente, para moverse por meses. */
export function shiftMonth(day: string, months: number): string {
  return addMonths(`${day.slice(0, 7)}-01`, months);
}

/** Los días visibles de una vista: la semana o la cuadrícula del mes. */
export function visibleDays(view: CalendarView, day: string): string[] {
  return view === "semana" ? weekDays(day) : monthDays(day);
}

/** Las capas pedidas en la dirección; sin parámetro o sin ninguna válida, todas. */
export function parseLayers(raw: string | string[] | undefined): CalendarLayer[] {
  const values = (Array.isArray(raw) ? raw : raw ? [raw] : []).flatMap((item) => item.split(","));
  const wanted = CALENDAR_LAYERS.filter((layer) => values.includes(layer));
  return wanted.length > 0 ? wanted : [...CALENDAR_LAYERS];
}

/** Los días que toca un elemento de varios días (una edición), recortados a la vista. */
export function daysCovered(
  firstDay: string,
  lastDay: string,
  visible: readonly string[],
): string[] {
  return visible.filter((day) => day >= firstDay && day <= lastDay);
}

/** Los elementos con hora que se cruzan con otro de la vista, según `calendarOverlap` (ADR-197). */
export function overlappingIds(
  items: ReadonlyArray<{ id: string; startsAt: Date; endsAt: Date }>,
): Set<string> {
  const sorted = [...items].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const ids = new Set<string>();
  for (const [index, a] of sorted.entries()) {
    for (const b of sorted.slice(index + 1)) {
      if (!calendarOverlap(a, b)) break;
      ids.add(a.id);
      ids.add(b.id);
    }
  }
  return ids;
}
