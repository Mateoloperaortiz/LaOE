import type { Game2048Denial } from "../game2048-types";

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
