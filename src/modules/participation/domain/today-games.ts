import type { GamerGame } from "../gamer-types";
import type { TodayPanal } from "../panal-types";
import { getTodayColor } from "./color";
import { getTodayGame2048 } from "./game2048";
import { getTodayPanal } from "./panal";
import { getTodaySudoku } from "./sudoku";
import { getTodayWordle } from "./wordle";

export interface TodayGame {
  availability: TodayPanal["availability"];
  /** Ya le sumó hoy a la persona. */
  credited: boolean;
}

/** Cómo va cada juego hoy, para la biblioteca. No inicia partidas. */
export async function getTodayGames(personId: string): Promise<Record<GamerGame, TodayGame>> {
  const [wordle, game2048, sudoku, panal, color] = await Promise.all([
    getTodayWordle(personId),
    getTodayGame2048(personId),
    getTodaySudoku(personId),
    getTodayPanal(personId),
    getTodayColor(personId),
  ]);
  const state = ({ availability }: Pick<TodayGame, "availability">, credit: unknown) => ({
    availability,
    credited: Boolean(credit),
  });
  return {
    WORDLE: state(wordle, wordle.game?.status === "WON"),
    GAME2048: state(game2048, game2048.credited),
    SUDOKU: state(sudoku, sudoku.credited),
    PANAL: state(panal, panal.game?.points),
    COLOR: state(color, color.credited),
  };
}
