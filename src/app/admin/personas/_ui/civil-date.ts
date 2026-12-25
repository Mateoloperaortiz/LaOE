import { formatDate } from "@/shared/lib/dates";

/** Un día de calendario (`2026-09-13`) como fecha larga: al mediodía UTC no cambia de día en Bogotá. */
export function civilDate(day: string): string {
  return formatDate(new Date(`${day}T12:00:00Z`));
}
