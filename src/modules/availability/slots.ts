// Un bloque es media hora de un día, contado desde 0: `día * SLOTS_PER_DAY + media hora`.
export const SLOTS_PER_DAY = 48;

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
