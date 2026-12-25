"use server";

import { requireActorContext } from "@/app/_lib/actor";
import { startPanalAs, submitPanalWordAs } from "@/modules/participation";
import type { PanalResult } from "@/modules/participation/panal-types";
import { revalidateGame } from "../revalidate";

function revalidate(result: PanalResult) {
  if (result.ok) revalidateGame("/app/juegos/panal", result.game.points);
}

export async function startPanalAction(day: string): Promise<PanalResult> {
  const actor = await requireActorContext("/app/juegos/panal");
  const result = await startPanalAs(actor, day);
  revalidate(result);
  return result;
}

export async function submitPanalAction(input: unknown): Promise<PanalResult> {
  const actor = await requireActorContext("/app/juegos/panal");
  const result = await submitPanalWordAs(actor, input);
  revalidate(result);
  return result;
}
