import type { PublicEdition } from "@/modules/events";
import { dateKeyIn } from "@/shared/lib/dates-pure";
import type { Admission } from "./open-admission";

/** El momento del titular de la portada (ADR-189). */
export type HomeMoment =
  | { kind: "convocatoria"; admission: Admission }
  | { kind: "evento"; edition: PublicEdition; days: number }
  | { kind: "semestre" };

/** Hasta cuántos días antes de una edición el titular de la portada es la edición. */
const EVENT_WEEK_DAYS = 7;

/** Días civiles, en la zona de la app, entre hoy y un instante: 0 es hoy y un negativo ya pasó. */
export function daysUntil(instant: Date, now: Date, timeZone: string): number {
  const dayStart = (date: Date) => Date.parse(`${dateKeyIn(timeZone, date)}T00:00:00Z`);
  return Math.round((dayStart(instant) - dayStart(now)) / 86_400_000);
}

// La convocatoria manda: la edición sigue en «Próximo encuentro», debajo del titular.
export function homeMoment({
  admission,
  nextEdition,
  now,
  timeZone,
}: {
  admission: Admission | null;
  nextEdition: PublicEdition | null;
  now: Date;
  timeZone: string;
}): HomeMoment {
  if (admission) {
    return { kind: "convocatoria", admission };
  }
  if (nextEdition) {
    const days = daysUntil(nextEdition.startsAt, now, timeZone);
    if (days >= 0 && days <= EVENT_WEEK_DAYS) {
      return { kind: "evento", edition: nextEdition, days };
    }
  }
  return { kind: "semestre" };
}
