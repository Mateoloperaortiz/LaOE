import { conventionalTermDates } from "@/modules/terms";

function calendarTerm(year: number, semester: 1 | 2) {
  const code = `${year}-${semester}`;
  return { code, semester, ...conventionalTermDates(code) };
}

/** Calendario sintético: semestres completos, sin los recesos del calendario real de la OE. */
export function calendarFor(now: Date) {
  if (!Number.isFinite(now.getTime())) throw new Error("Fecha E2E inválida");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(now);
  const year = Number(day.slice(0, 4));
  const semester = Number(day.slice(5, 7)) <= 6 ? 1 : 2;
  return {
    day,
    current: calendarTerm(year, semester),
    previous: semester === 1 ? calendarTerm(year - 1, 2) : calendarTerm(year, 1),
  };
}

export const E2E_CALENDAR = calendarFor(new Date());
export const E2E_TERM = E2E_CALENDAR.current;

/** Fecha del escenario: mañana, o el último día del término si mañana ya queda fuera. */
export function withinTermInput(hour = 18, calendar = E2E_CALENDAR): string {
  const tomorrow = new Date(`${calendar.day}T12:00:00-05:00`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const day = tomorrow.toISOString().slice(0, 10);
  return `${day > calendar.current.endsOn ? calendar.current.endsOn : day}T${String(hour).padStart(2, "0")}:00`;
}
