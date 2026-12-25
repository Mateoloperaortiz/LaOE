"use server";

import "server-only";
import { requireActorContext } from "@/app/_lib/actor";
import { startPanalAs, submitPanalWordAs } from "@/modules/participation";
import type { PanalResult } from "@/modules/participation/panal-types";
import { revalidateGame } from "../revalidate";

const PAGE = "/app/juegos/panal";

function revalidate(result: PanalResult) {
  if (result.ok) revalidateGame(PAGE, result.game.points);
}

export async function startPanalAction(day: string): Promise<PanalResult> {
  const actor = await requireActorContext(PAGE);
  const result = await startPanalAs(actor, day);
  revalidate(result);
  return result;
}

export async function submitPanalAction(input: unknown): Promise<PanalResult> {
  const actor = await requireActorContext(PAGE);
  const result = await submitPanalWordAs(actor, input);
  revalidate(result);
  return result;
}
