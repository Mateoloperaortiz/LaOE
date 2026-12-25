import { normalizeGameWord } from "./game-word";
import type { WordleGameView, WordleLetterState } from "./wordle-types";

/** Reglas públicas compartidas por la validación del servidor y la explicación del premio. */
export const WORDLE_MAX_ATTEMPTS = 6;

export function isWordleWord(value: string): boolean {
  return /^[A-ZÑ]{5}$/.test(value);
}

/** Lo que queda de lo tecleado: hasta cinco letras del juego. */
export function typedWordleWord(value: string): string {
  return normalizeGameWord(value)
    .replace(/[^A-ZÑ]/g, "")
    .slice(0, 5);
}

export function wordleReward(attempt: number): number {
  return Number.isInteger(attempt) && attempt >= 1 && attempt <= WORDLE_MAX_ATTEMPTS
    ? 7 - attempt
    : 0;
}

/** Del mejor al peor: es también el orden de sus nombres en la lista T-1240. */
export const WORDLE_LETTER_STATES = [
  "correct",
  "present",
  "absent",
] as const satisfies readonly WordleLetterState[];

export const WORDLE_KEYBOARD = ["QWERTYUIOP", "ASDFGHJKLÑ", "ZXCVBNM"];

/** El mejor estado que ya se sabe de cada letra, para pintar el teclado. */
export function knownWordleLetters(
  attempts: WordleGameView["attempts"],
): Map<string, WordleLetterState> {
  const known = new Map<string, WordleLetterState>();
  for (const { guess, feedback } of attempts) {
    Array.from(guess).forEach((letter, index) => {
      const state = feedback[index];
      const before = known.get(letter);
      if (
        state &&
        (!before || WORDLE_LETTER_STATES.indexOf(state) < WORDLE_LETTER_STATES.indexOf(before))
      ) {
        known.set(letter, state);
      }
    });
  }
  return known;
}
