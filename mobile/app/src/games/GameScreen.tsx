import { ColorGame } from "./ColorGame";
import { Game2048 } from "./Game2048";
import type { GameSlug } from "./game";
import { Panal } from "./Panal";
import { Sudoku } from "./Sudoku";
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
