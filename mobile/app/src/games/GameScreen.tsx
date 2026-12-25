import { ColorGame } from "./ColorGame";
import type { GameProps, GameSlug } from "./game";
import { Native2048 } from "./Native2048";
import { Panal } from "./Panal";
import { Sudoku } from "./Sudoku";
import { Wordle } from "./Wordle";

export type { GameSlug } from "./game";

export function GameScreen({ game, ...props }: GameProps & { game: GameSlug }) {
  switch (game) {
    case "wordle":
      return <Wordle {...props} />;
    case "panal":
      return <Panal {...props} />;
    case "2048":
      return <Native2048 {...props} />;
    case "sudoku":
      return <Sudoku {...props} />;
    case "color":
      return <ColorGame {...props} />;
  }
}
