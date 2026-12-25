import type { DailyGameDenial, DailyGameToday } from "./daily-game-types";

export type PanalCheckpointId = 1 | 2 | 3;

export interface PanalPuzzleView {
  letters: string;
  center: string;
  totalWords: number;
  maxScore: number;
  geniusScore: number;
}

export interface PanalGameView {
  id: string;
  day: string;
  words: string[];
  score: number;
  points: number;
  awardedCheckpoints: PanalCheckpointId[];
  complete: boolean;
}

export interface TodayPanal extends Pick<DailyGameToday, "day" | "nextAvailableAt"> {
  checkpointsEnabled: boolean;
  availability: DailyGameToday["availability"] | "DICTIONARY_UNAVAILABLE";
  puzzle: PanalPuzzleView | null;
  game: PanalGameView | null;
}

export type PanalDenial =
  | DailyGameDenial
  | "DICTIONARY_UNAVAILABLE"
  | "TOO_SHORT"
  | "MISSING_CENTER"
  | "OUTSIDE_LETTERS"
  | "UNKNOWN_WORD";

export type PanalResult =
  | { ok: true; game: PanalGameView; added: boolean }
  | { ok: false; reason: PanalDenial; game?: PanalGameView };

export interface SubmitPanalInput {
  gameId: string;
  word: string;
}
