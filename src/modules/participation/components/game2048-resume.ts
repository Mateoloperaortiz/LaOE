import { GAME2048_MAX_MOVES } from "../game2048-engine";
import type { Game2048Denial, Game2048State } from "../game2048-types";

// Lo que el tablero del 2048 decide sin tocar el DOM (ADR-075, ADR-122).

/**
 * ¿Al tablero ya no le queda jugada? Es la misma condición con la que el motor deja de aplicarlas:
 * la pantalla cierra ese tablero, porque dejarlo «en juego» no ofrece ninguna salida.
 */
export function game2048Finished(state: Pick<Game2048State, "over" | "moves">): boolean {
  return state.over || state.moves >= GAME2048_MAX_MOVES;
}

// Por negativa, para que una nueva no compile sin decidirse acá.
const RELEASES: Record<Game2048Denial, boolean> = {
  // Esa partida ya no está abierta en la casa: se cerró por otro lado (otra pestaña), no existe o
  // se le pasó el día.
  FINISHED: true,
  NOT_FOUND: true,
  REQUEST_CONFLICT: true,
  EXPIRED: true,
  // La casa ya no la cierra.
  NO_TERM: true,
  TERM_CLOSED: true,
  NOT_ELIGIBLE: true,
  // La casa no acepta lo que el navegador guardó, y volver a mandarlo recibe lo mismo.
  INVALID_INPUT: true,
  INVALID_MOVES: true,
};

/**
 * ¿El tablero suelta su partida cuando la casa niega empezar o cerrar? Una que se quedara no tendría
 * salida: ninguna jugada la cierra (ADR-123). Un envío sin respuesta no es una negativa: ahí se
 * conserva y queda «Reintentar envío».
 */
export function game2048ReleasedBy(reason: Game2048Denial): boolean {
  return RELEASES[reason];
}
