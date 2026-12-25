import { getEnv } from "@/env";
import {
  addBusinessDaysIn,
  atHourIn,
  civilNoon,
  dateKeyIn,
  utcToZonedInput,
  zonedInputToUtc,
} from "./dates-pure";

export {
  APP_TIME_ZONE,
  atHourIn,
  civilNoon,
  dateKeyIn,
  hourIn,
  LOCAL_INPUT,
  startOfTodayIn,
  utcToZonedInput,
  zonedInputToUtc,
} from "./dates-pure";

// Presentación en America/Bogota; la base y el proceso viven en UTC (ADR-020).

export function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: getEnv().APP_TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Solo la fecha, larga ("3 de septiembre de 2026"), en la zona de la app. */
export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: getEnv().APP_TIMEZONE,
    dateStyle: "long",
  }).format(date);
}

/** Un día «AAAA-MM-DD», que no tiene hora, con el formato de `formatDate`. */
export function formatDay(day: string): string {
  return formatDate(civilNoon(day));
}

/** El día y el mes, sin año ("3 de septiembre"), en la zona de la app: para un afiche. */
export function formatDayMonth(date: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: getEnv().APP_TIMEZONE,
    day: "numeric",
    month: "long",
  }).format(date);
}

/** Solo la hora ("6:00 p. m."), en la zona de la app. */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: getEnv().APP_TIMEZONE,
    timeStyle: "short",
  }).format(date);
}

/** Rango legible: "3 de septiembre de 2026, 6:00 p. m. a 9:00 p. m." o dos fechas completas si cambia el día. */
export function formatDateRange(start: Date, end: Date | null): string {
  if (!end) {
    return `${formatDate(start)}, ${formatTime(start)}`;
  }
  const sameDay = dateKeyIn(getEnv().APP_TIMEZONE, start) === dateKeyIn(getEnv().APP_TIMEZONE, end);
  if (sameDay) {
    return `${formatDate(start)}, ${formatTime(start)} a ${formatTime(end)}`;
  }
  return `${formatDateTime(start)} a ${formatDateTime(end)}`;
}

/** "AAAA-MM-DD" de hoy en la zona de la app: la fecha con la que se deriva el término actual (ADR-004). */
export function todayKey(now = new Date()): string {
  return dateKeyIn(getEnv().APP_TIMEZONE, now);
}

/** Suma días hábiles a partir de un instante, contados sobre el día civil de la zona de la app. */
export function addBusinessDays(from: Date, days: number): Date {
  return addBusinessDaysIn(getEnv().APP_TIMEZONE, from, days);
}

export function bogotaInputToUtc(value: string): Date {
  return zonedInputToUtc(value, getEnv().APP_TIMEZONE);
}

/** Las `hour` en punto de ese día ("AAAA-MM-DD") en la zona de la app. */
export function bogotaHourToUtc(dayKey: string, hour: number): Date {
  return atHourIn(getEnv().APP_TIMEZONE, dayKey, hour);
}

export function utcToBogotaInput(date: Date): string {
  return utcToZonedInput(date, getEnv().APP_TIMEZONE);
}
