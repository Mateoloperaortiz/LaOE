// Reglas compartidas sin diccionario ni I/O. Las palabras válidas viven solo en el servidor.
import type { PanalCheckpointId, PanalGameView } from "./panal-types";

/** Las reglas de antes de las metas. */
export const PANAL_LEGACY_RULES_VERSION = "es-7-v1";
export const PANAL_RULES_VERSION = "es-7-v2";
export const PANAL_REWARD = 6;
// Día civil de Colombia; antes del corte se conservan catálogo, reglas y premio originales.
const PANAL_CHECKPOINTS_START_DAY = "2026-09-24";
export function hasPanalCheckpoints(day: string): boolean {
  return day >= PANAL_CHECKPOINTS_START_DAY;
}
export const PANAL_RANK_PERCENTAGES = [0, 2, 5, 8, 15, 25, 40, 50, 70] as const;

export function isSupportedPanalRules(version: string): boolean {
  return version === PANAL_LEGACY_RULES_VERSION || version === PANAL_RULES_VERSION;
}

/** La tercera meta pide el puntaje de Genio, no palabras. */
export const PANAL_CHECKPOINT_WORDS: Record<Exclude<PanalCheckpointId, 3>, number> = {
  1: 5,
  2: 10,
};

export function panalCheckpoints(
  geniusScore: number,
): { id: PanalCheckpointId; points: number; words: number; score: number }[] {
  return [
    { id: 1, points: 1, words: PANAL_CHECKPOINT_WORDS[1], score: 0 },
    { id: 2, points: 2, words: PANAL_CHECKPOINT_WORDS[2], score: 0 },
    { id: 3, points: 3, words: 0, score: geniusScore },
  ];
}

export function reachedPanalCheckpoints(words: number, score: number, geniusScore: number) {
  return panalCheckpoints(geniusScore).filter(
    (checkpoint) => words >= checkpoint.words && score >= checkpoint.score,
  );
}

/** Las metas alcanzadas que todavía no se pagan. */
export function owedPanalCheckpoints(
  game: Pick<PanalGameView, "words" | "score" | "awardedCheckpoints">,
  geniusScore: number,
) {
  return reachedPanalCheckpoints(game.words.length, game.score, geniusScore).filter(
    (checkpoint) => !game.awardedCheckpoints.includes(checkpoint.id),
  );
}

/** Mezcla las letras de afuera; si quedaron igual, las corre un puesto para que se note. */
export function shufflePanalLetters(letters: readonly string[]): string[] {
  const next = [...letters];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j] as string, next[i] as string];
  }
  if (next.join("") === letters.join("")) next.push(...next.splice(0, 1));
  return next;
}

/** El tope de letras del patrón de `panalWordError`, para cortar lo tecleado. */
export const PANAL_MAX_WORD_LENGTH = 32;

export function panalWordError(word: string, letters: string, center: string) {
  if (word.length < 4) return "TOO_SHORT";
  if (!/^[A-ZÑ]{4,32}$/.test(word)) return "INVALID_INPUT";
  if (!word.includes(center)) return "MISSING_CENTER";
  if ([...word].some((letter) => !letters.includes(letter))) return "OUTSIDE_LETTERS";
  return null;
}

export function isPanalPangram(word: string): boolean {
  return new Set(word).size === 7;
}

/** Recibe una palabra ya validada. */
export function panalWordScore(word: string): number {
  return (word.length === 4 ? 1 : word.length) + (isPanalPangram(word) ? 7 : 0);
}

export function panalGeniusScore(maxScore: number): number {
  return Math.ceil((maxScore * 70) / 100);
}

export function panalRank(score: number, maxScore: number): number {
  if (score >= maxScore) return PANAL_RANK_PERCENTAGES.length;
  return PANAL_RANK_PERCENTAGES.findLastIndex(
    (percent) => score >= Math.ceil((maxScore * percent) / 100),
  );
}
