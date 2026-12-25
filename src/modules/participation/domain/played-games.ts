import { and, isNotNull, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import { colorRun, panalGame, sudokuRun, wordleGame } from "../schema";

// Qué partida cuenta como jugada en el resumen del semestre y en las metas. El Panal cuenta con solo
// empezarlo; el 2048 no se cuenta, y no hay una decisión escrita que diga por qué.
const PLAYED_GAMES = [
  { game: wordleGame, finished: isNotNull(wordleGame.completedAt) },
  { game: sudokuRun, finished: isNotNull(sudokuRun.finishedAt) },
  { game: colorRun, finished: isNotNull(colorRun.finishedAt) },
  { game: panalGame, finished: undefined },
];
type PlayedGame = (typeof PLAYED_GAMES)[number]["game"];

export async function countPlayedGames(
  where: (game: PlayedGame) => SQL | undefined,
): Promise<number> {
  const counts = await Promise.all(
    PLAYED_GAMES.map(({ game, finished }) => getDb().$count(game, and(where(game), finished))),
  );
  return counts.reduce((sum, n) => sum + n, 0);
}
