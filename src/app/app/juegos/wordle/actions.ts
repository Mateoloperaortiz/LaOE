"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { requireActorContext } from "@/app/_lib/actor";
import { submitWordleGuess } from "@/app/_lib/wordle-guess";
import { startWordleAs } from "@/modules/participation";
import type { WordleResult } from "@/modules/participation/wordle-types";

const PAGE = "/app/juegos/wordle";

/** Revalida también el resumen y la biblioteca: los dos muestran el estado del juego. */
function revalidateWordle(won = false) {
  revalidatePath(PAGE);
  revalidatePath("/app/juegos");
  revalidatePath("/app/gh-points");
  if (won) revalidatePath("/app");
}

export async function startWordleAction(): Promise<WordleResult> {
  const result = await startWordleAs(await requireActorContext(PAGE));
  if (result.ok) revalidateWordle();
  return result;
}

export async function submitWordleAction(input: unknown): Promise<WordleResult> {
  const result = await submitWordleGuess(await requireActorContext(PAGE), input);
  if (result.ok || result.game) revalidateWordle(result.ok && result.game.status === "WON");
  return result;
}
