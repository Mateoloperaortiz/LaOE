import "server-only";
import {
  getGamerLeaderboard,
  getGamerProfile,
  getTodayGames,
  type TodayGame,
} from "@/modules/participation";
import { getCurrentTerm, listAllTerms } from "@/modules/terms";

/** La biblioteca de juegos en su orden; Color va aparte, arriba (ADR-134). */
export const GAME_CATALOGUE = [
  { game: "WORDLE", href: "/app/juegos/wordle", name: "T-2626", summary: "T-2627" },
  { game: "GAME2048", href: "/app/juegos/2048", name: "T-2628", summary: "T-2629" },
  { game: "SUDOKU", href: "/app/juegos/sudoku", name: "T-2675", summary: "T-2676" },
  { game: "PANAL", href: "/app/juegos/panal", name: "T-2722", summary: "T-2723" },
] as const;

export type GameStatus = 0 | 1 | 2; // T-2623: disponible hoy · ya sumaste hoy · no disponible ahora

export function gameStatus({ playable, credited }: TodayGame): GameStatus {
  if (!playable) return 2;
  return credited ? 1 : 0;
}

/** Los juegos de hoy y la temporada del semestre `termId`, o del vigente si no es uno de los que hay. */
export async function loadGames(personId: string, termId: string | null | undefined) {
  const [games, terms, current] = await Promise.all([
    getTodayGames(personId),
    listAllTerms(),
    getCurrentTerm(),
  ]);
  const term = terms.find(({ id }) => id === termId) ?? current;
  const [profile, leaderboard] = term
    ? await Promise.all([getGamerProfile(personId, term.id), getGamerLeaderboard(term.id)])
    : [null, []];
  return { games, terms, current, term, profile, leaderboard };
}
