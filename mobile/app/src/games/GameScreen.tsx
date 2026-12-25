import { ColorGame } from "./ColorGame";
import type { GameSlug } from "./game";
import { Native2048 } from "./Native2048";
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
      return <Native2048 />;
    case "sudoku":
      return <Sudoku />;
    case "color":
      return <ColorGame />;
  }
}
