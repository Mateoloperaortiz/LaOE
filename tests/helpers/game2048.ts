import {
  applyGame2048Move,
  GAME2048_MAX_MOVES,
  newGame2048,
} from "@/modules/participation/game2048-engine";
import type { Game2048Move, Game2048State } from "@/modules/participation/game2048-types";

const ORDER: Game2048Move[] = ["L", "U", "R", "D"];

/**
 * Semilla con la que `playOut` pasa el primer umbral de premio. Con la semilla aleatoria del
 * servidor, la heurística se queda bajo 1.000 puntos en el 2,5 % de las partidas (50.000 semillas,
 * medido el 2026-09-18) y esa partida no acredita: las pruebas que necesitan un crédito usan esta.
 */
export const SEED_OVER_THRESHOLD = "36e7e815ffd7e027";

/** Juega de verdad con una heurística simple: las listas de prueba son siempre reproducibles. */
export function playOut(seed: string): { state: Game2048State; moves: string } {
  let state = newGame2048(seed);
  const moves: Game2048Move[] = [];
  while (!state.over && moves.length < GAME2048_MAX_MOVES) {
    let best: { move: Game2048Move; next: Game2048State; value: number } | null = null;
    for (const move of ORDER) {
      const next = applyGame2048Move(state, move);
      if (!next) continue;
      const value = next.board.filter((cell) => cell === 0).length * 100 + next.score;
      if (!best || value > best.value) best = { move, next, value };
    }
    if (!best) break;
    state = best.next;
    moves.push(best.move);
  }
  return { state, moves: moves.join("") };
}
