// Contrato serializable; los componentes no importan dominio ni diccionarios privados.

import type { DailyGameDenial, DailyGameToday } from "./daily-game-types";

export type WordleLetterState = "correct" | "present" | "absent";
type WordleStatus = "IN_PROGRESS" | "WON" | "LOST" | "EXPIRED";

interface WordleAttemptView {
  ordinal: number;
  guess: string;
  feedback: WordleLetterState[];
}

export interface WordleGameView {
  id: string;
  day: string;
  termId: string;
  status: WordleStatus;
  attempts: WordleAttemptView[];
  points: number;
  /** Nunca se incluye la respuesta de una partida vigente sin terminar. */
  answer: string | null;
  nextAvailableAt: string;
}

export interface TodayWordle extends DailyGameToday {
  game: WordleGameView | null;
}

export type WordleDenial =
  | DailyGameDenial
  | "FINISHED"
  | "STALE_ATTEMPT"
  | "UNKNOWN_WORD"
  | "DICTIONARY_UNAVAILABLE"
  | "EXHAUSTED"
  | "REQUEST_CONFLICT";

export interface SubmitWordleInput {
  gameId: string;
  guess: string;
  requestId: string;
  /** Próximo ordinal que el navegador espera enviar, de 1 a 6. */
  expectedAttempt: number;
}

export type WordleResult =
  | { ok: true; game: WordleGameView }
  | { ok: false; reason: WordleDenial; game?: WordleGameView };
