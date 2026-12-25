// Fechas sin entorno ni I/O (ADR-083): lo que reciben la zona por parámetro. Lo pueden importar los
// `*-pure.ts` y los componentes cliente; `dates.ts` suma las envolturas que leen `APP_TIMEZONE`.

/**
 * Zona de la app para el código que no puede leer el entorno. Es el valor por defecto de `APP_TIMEZONE`
 * (src/env.ts); Colombia no tiene horario de verano.
 */
export const APP_TIME_ZONE = "America/Bogota";

/**
 * Suma días hábiles y conserva la hora. Hábil es de lunes a viernes en el día civil de la zona, sin
 * festivos (ADR-118; festivos y hora de corte son la decisión abierta 33). Avanza de a 24 horas,
 * que es un día civil en una zona sin horario de verano.
 */
export function addBusinessDaysIn(timeZone: string, from: Date, days: number): Date {
  const result = new Date(from.getTime());
  let remaining = days;
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    if (!isWeekendIn(timeZone, result)) {
      remaining -= 1;
    }
  }
  return result;
}

/** Si ese instante cae en sábado o domingo en la zona dada. */
function isWeekendIn(timeZone: string, at: Date): boolean {
  const weekday = new Date(`${dateKeyIn(timeZone, at)}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export const DAY_MS = 86_400_000;

/** El mediodía UTC de un día «AAAA-MM-DD»: cae en ese mismo día en Colombia, sea cual sea la hora. */
export function civilNoon(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

/** Lee cada parte de un instante (año, mes, día, hora de 0 a 23 y minuto) en la zona dada. */
function zonedParts(timeZone: string, at: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  return (type: "year" | "month" | "day" | "hour" | "minute") =>
    parts.find((part) => part.type === type)?.value ?? "00";
}

/** "AAAA-MM-DD" de un instante en la zona dada. */
export function dateKeyIn(timeZone: string, at: Date): string {
  const part = zonedParts(timeZone, at);
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * El día civil de Colombia de un instante, con la zona fija, para código que no lee el entorno:
 * recortarlo en UTC adelanta el día de 19:00 a 24:00. Es también la clave de los topes y de las
 * partidas (ADR-119).
 */
export function dayKeyFor(at: Date): string {
  return dateKeyIn(APP_TIME_ZONE, at);
}

/** Hora (0 a 23) de un instante en la zona dada. */
export function hourIn(timeZone: string, at: Date): number {
  return Number(zonedParts(timeZone, at)("hour"));
}

/** Medianoche de hoy en la zona dada, como instante UTC. */
export function startOfTodayIn(timeZone: string, now = new Date()): Date {
  return atHourIn(timeZone, dateKeyIn(timeZone, now), 0);
}

/** Desfase de la zona en ese instante: su hora local menos la UTC. */
function zoneOffsetMinutes(timeZone: string, at: Date): number {
  const part = zonedParts(timeZone, at);
  const asUtc = Date.UTC(
    Number(part("year")),
    Number(part("month")) - 1,
    Number(part("day")),
    Number(part("hour")),
    Number(part("minute")),
  );
  return Math.round((asUtc - at.getTime()) / 60_000);
}

export const LOCAL_INPUT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** "AAAA-MM-DDTHH:mm" escrito en la zona dada (un `datetime-local`) → instante UTC. */
export function zonedInputToUtc(value: string, timeZone: string): Date {
  if (!LOCAL_INPUT.test(value)) {
    throw new Error(`Fecha y hora inválidas: ${value}`);
  }
  const naive = new Date(`${value}:00Z`); // como si fuera UTC
  const offsetMinutes = zoneOffsetMinutes(timeZone, naive);
  return new Date(naive.getTime() - offsetMinutes * 60_000);
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Un día "AAAA-MM-DD" que existe en el calendario, o `null`: el 30 de febrero no pasa. */
export function parseDayKey(raw: string | undefined | null): string | null {
  if (!raw || !DAY_KEY.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw ? null : raw;
}

/** El instante en que dan las `hour` en punto de ese día ("AAAA-MM-DD") en la zona dada. */
export function atHourIn(timeZone: string, dayKey: string, hour: number): Date {
  if (!DAY_KEY.test(dayKey) || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error(`Día u hora inválidos: ${dayKey} ${hour}`);
  }
  return zonedInputToUtc(`${dayKey}T${String(hour).padStart(2, "0")}:00`, timeZone);
}

/** El último milisegundo de ese día ("AAAA-MM-DD") en Colombia. */
export function endOfDay(dayKey: string): Date {
  return new Date(atHourIn(APP_TIME_ZONE, addDays(dayKey, 1), 0).getTime() - 1);
}

/**
 * Un día ("AAAA-MM-DD") más `days` días, o menos si es negativo, sin zona ni horas. Es la única
 * suma de días de la casa (ADR-121).
 */
export function addDays(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Un día ("AAAA-MM-DD") más `months` meses; si el mes no tiene ese día, su último. */
export function addMonths(dayKey: string, months: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

export function addYears(dayKey: string, years: number): string {
  return addMonths(dayKey, years * 12);
}

/**
 * Los días de calendario que van de un día ("AAAA-MM-DD") a otro, negativos si el segundo es
 * anterior. Es la inversa de `addDays` y la única resta de días de la casa.
 */
export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round(
    (new Date(`${toKey}T00:00:00Z`).getTime() - new Date(`${fromKey}T00:00:00Z`).getTime()) /
      DAY_MS,
  );
}

/** El lunes de la semana de un día ("AAAA-MM-DD"): las semanas de la casa van de lunes a domingo. */
export function mondayOf(dayKey: string): string {
  const weekday = new Date(`${dayKey}T00:00:00Z`).getUTCDay();
  return addDays(dayKey, weekday === 0 ? -6 : 1 - weekday);
}

/**
 * El día de la mitad entre dos días ("AAAA-MM-DD"), hacia abajo. Es la única escritura de «la mitad
 * del término» (ADR-122); quien la compara con «hoy» trae el día civil de Colombia.
 */
export function midpointDay(startKey: string, endKey: string): string {
  return addDays(startKey, Math.floor(daysBetween(startKey, endKey) / 2));
}

/**
 * La medianoche que le sigue a ese instante en la zona dada. Va por el día y no por horas sumadas.
 */
export function startOfNextDayIn(timeZone: string, at: Date): Date {
  return atHourIn(timeZone, addDays(dateKeyIn(timeZone, at), 1), 0);
}

/** Instante UTC → "AAAA-MM-DDTHH:mm" en la zona dada, para rellenar un `datetime-local`. */
export function utcToZonedInput(date: Date, timeZone: string): string {
  const part = zonedParts(timeZone, date);
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

/** Dos actividades coinciden al empezar juntas o si la segunda comienza antes de terminar la primera. */
export function calendarOverlap(
  a: { startsAt: Date; endsAt: Date },
  b: { startsAt: Date; endsAt: Date },
): boolean {
  return +a.startsAt === +b.startsAt || (a.startsAt < b.endsAt && b.startsAt < a.endsAt);
}
