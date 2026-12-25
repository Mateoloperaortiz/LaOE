// Un bloque es media hora de un día, contado desde 0: `día * SLOTS_PER_DAY + media hora`.
export const SLOTS_PER_DAY = 48;
export const WEEK_SLOTS = 7 * SLOTS_PER_DAY;

/** Cuántas fechas admite una propuesta de reunión. */
export const MAX_POLL_DATES = 14;

/** El minuto del día en que empieza el bloque. */
export function minuteOf(slot: number): number {
  return (slot % SLOTS_PER_DAY) * 30;
}

/** De media en media hora, con los dos extremos. */
export function minutesBetween(start: number, end: number): number[] {
  return Array.from({ length: (end - start) / 30 + 1 }, (_, index) => start + index * 30);
}

export function sortedSlots(slots: Iterable<number>): number[] {
  return [...new Set(slots)].sort((a, b) => a - b);
}

/** Marca o borra unos bloques sin tocar los demás. */
export function withSlots(selected: number[], slots: number[], add: boolean): number[] {
  return add
    ? sortedSlots([...selected, ...slots])
    : sortedSlots(selected).filter((slot) => !slots.includes(slot));
}

export function timeLabel(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}
