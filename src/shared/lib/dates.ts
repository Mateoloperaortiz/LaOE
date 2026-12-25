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
  LOCAL_INPUT,
} from "./dates-pure";

// Presentación en America/Bogota; la base y el proceso viven en UTC (ADR-020).

function format(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: getEnv().APP_TIMEZONE,
    ...options,
  }).format(date);
}

export function formatDateTime(date: Date): string {
  return format(date, { dateStyle: "medium", timeStyle: "short" });
}

/** Solo la fecha, larga ("3 de septiembre de 2026"). */
export function formatDate(date: Date): string {
  return format(date, { dateStyle: "long" });
}

/** Un día «AAAA-MM-DD», que no tiene hora, con el formato de `formatDate`. */
export function formatDay(day: string): string {
  return formatDate(civilNoon(day));
}

/** Un día «AAAA-MM-DD» corto y con su día de la semana («jue, 3 de sept»). */
export function formatWeekday(day: string): string {
  return format(civilNoon(day), { weekday: "short", day: "numeric", month: "short" });
}

/** El día y el mes, sin año ("3 de septiembre"): para un afiche. */
export function formatDayMonth(date: Date): string {
  return format(date, { day: "numeric", month: "long" });
}

/** Solo la hora ("6:00 p. m."). */
export function formatTime(date: Date): string {
  return format(date, { timeStyle: "short" });
}

/** Rango legible: "3 de septiembre de 2026, 6:00 p. m. a 9:00 p. m." o dos fechas completas si cambia el día. */
export function formatDateRange(start: Date, end: Date | null): string {
  if (!end) {
    return `${formatDate(start)}, ${formatTime(start)}`;
  }
  if (todayKey(start) === todayKey(end)) {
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
