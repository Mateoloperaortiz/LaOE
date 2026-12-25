import type { ReactNode } from "react";
import type { GamerGame } from "../gamer-types";
import styles from "./GamePreview.module.css";

const PREVIEWS: Record<Exclude<GamerGame, "COLOR">, ReactNode> = {
  WORDLE: (
    <span className={styles.word}>
      {[1, 2, 3, 4, 5].map((cell) => (
        <i key={cell} />
      ))}
    </span>
  ),
  GAME2048: (
    <span className={styles.numbers}>
      {[2, 4, 8, 16].map((number) => (
        <span key={number}>{number}</span>
      ))}
    </span>
  ),
  SUDOKU: (
    <span className={styles.sudoku}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((cell) => (
        <span key={cell}>{cell % 2 === 1 ? cell : null}</span>
      ))}
    </span>
  ),
  PANAL: (
    <span className={styles.hive}>
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  ),
};

/** Miniaturas decorativas del gesto de cada juego, nunca resultados de una persona. */
export function GamePreview({ game, featured = false }: { game: GamerGame; featured?: boolean }) {
  if (game === "COLOR") {
    return (
      <span className={featured ? styles.colorFeature : styles.colors} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  }
  return (
    <span className={styles.preview} data-capa="juego" aria-hidden="true">
      {PREVIEWS[game]}
    </span>
  );
}
