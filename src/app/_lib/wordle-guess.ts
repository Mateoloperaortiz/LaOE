import { z } from "zod";
import { submitWordleGuessAs } from "@/modules/participation";
import type { WordleResult } from "@/modules/participation/wordle-types";
import type { CommandActor } from "./actor";

const guessSchema = z.object({
  gameId: z.string().min(1).max(128),
  guess: z.string().min(1).max(32),
  requestId: z.uuid(),
  expectedAttempt: z.number().int().min(1).max(6),
});

/** Un intento del Wordle como lo mandan el navegador y la app: más estrecho que el comando. */
export async function submitWordleGuess(who: CommandActor, input: unknown): Promise<WordleResult> {
  const guess = guessSchema.safeParse(input);
  return guess.success
    ? submitWordleGuessAs(who, guess.data)
    : { ok: false, reason: "INVALID_INPUT" };
}
