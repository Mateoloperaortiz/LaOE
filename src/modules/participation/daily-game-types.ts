// Lo común al contrato de los juegos del día; cada juego lo amplía en su archivo de tipos.

/** Lo que dice la pantalla de hoy en todos los juegos. */
export interface DailyGameToday {
  day: string;
  nextAvailableAt: string;
  termId: string | null;
  availability: "AVAILABLE" | "NO_TERM" | "TERM_CLOSED" | "NOT_ELIGIBLE";
}

/** Las razones con que la guardia del día rechaza. */
export type DailyGameRefusal = "NO_TERM" | "EXPIRED" | "NOT_ELIGIBLE" | "TERM_CLOSED";

/** Las negativas de cualquier juego. */
export type DailyGameDenial = DailyGameRefusal | "INVALID_INPUT" | "NOT_FOUND";
