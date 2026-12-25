import { ColorGame } from "./ColorGame";
import { Game2048 } from "./Game2048";
import { Panal } from "./Panal";
import { Sudoku } from "./Sudoku";
import type { GameSlug } from "./useGame";
import { Wordle } from "./Wordle";

export function GameScreen({ game }: { game: GameSlug }) {
  switch (game) {
    case "wordle":
      return <Wordle />;
    case "panal":
      return <Panal />;
    case "2048":
      return <Game2048 />;
    case "sudoku":
      return <Sudoku />;
    case "color":
      return <ColorGame />;
  }
}
