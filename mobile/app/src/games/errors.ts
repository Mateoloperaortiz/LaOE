import type { ColorDenial } from "@domain/participation/color-types";
import type { Game2048Denial } from "@domain/participation/game2048-types";
import type { PanalDenial } from "@domain/participation/panal-types";
import type { SudokuDenial } from "@domain/participation/sudoku-types";
import type { WordleDenial } from "@domain/participation/wordle-types";

// Las negativas del dominio se muestran con el mismo catálogo que en Mi OE.
export const wordleError: Record<WordleDenial, string> = {
  INVALID_INPUT: "T-1243",
  NOT_FOUND: "T-1255",
  NOT_ELIGIBLE: "T-1250",
  NO_TERM: "T-1249",
  TERM_CLOSED: "T-1249",
  EXPIRED: "T-1252",
  FINISHED: "T-1267",
  STALE_ATTEMPT: "T-1253",
  UNKNOWN_WORD: "T-1244",
  DICTIONARY_UNAVAILABLE: "T-1251",
  EXHAUSTED: "T-1251",
  REQUEST_CONFLICT: "T-1255",
};

export const panalError: Record<PanalDenial, string> = {
  INVALID_INPUT: "T-2756",
  NOT_FOUND: "T-2755",
  NOT_ELIGIBLE: "T-1250",
  NO_TERM: "T-1249",
  TERM_CLOSED: "T-1249",
  DICTIONARY_UNAVAILABLE: "T-2755",
  EXPIRED: "T-2753",
  TOO_SHORT: "T-2746",
  MISSING_CENTER: "T-2747",
  OUTSIDE_LETTERS: "T-2748",
  UNKNOWN_WORD: "T-2749",
};

export const tilesError: Record<Game2048Denial, string> = {
  INVALID_INPUT: "T-2660",
  INVALID_MOVES: "T-2661",
  NOT_FOUND: "T-2660",
  NOT_ELIGIBLE: "T-2659",
  NO_TERM: "T-2658",
  TERM_CLOSED: "T-2658",
  EXPIRED: "T-2655",
  FINISHED: "T-2656",
  REQUEST_CONFLICT: "T-2660",
};

export const sudokuError: Record<SudokuDenial, string> = {
  INVALID_INPUT: "T-2717",
  NOT_FOUND: "T-2717",
  NOT_ELIGIBLE: "T-2716",
  NO_TERM: "T-2715",
  TERM_CLOSED: "T-2715",
  EXPIRED: "T-2713",
  FINISHED: "T-2714",
  OPEN_RUN: "T-2719",
  NOT_SOLVED: "T-2718",
  REQUEST_CONFLICT: "T-2717",
};

export const colorError: Record<ColorDenial, string> = {
  INVALID_INPUT: "T-3543",
  NOT_FOUND: "T-3543",
  NOT_ELIGIBLE: "T-3541",
  NO_TERM: "T-3542",
  TERM_CLOSED: "T-3542",
  EXPIRED: "T-3525",
  FINISHED: "T-3545",
  REQUEST_CONFLICT: "T-3545",
  ROUND_NOT_READY: "T-3545",
  TOO_EARLY: "T-3544",
};
