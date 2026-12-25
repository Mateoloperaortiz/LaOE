"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { requireActorContext } from "@/app/_lib/actor";
import {
  type ColorResult,
  nextColorRoundAs,
  startColorAs,
  submitColorRoundAs,
} from "@/modules/participation";

const PAGE = "/app/juegos/color";

const ownActor = () => requireActorContext(PAGE);

export async function startColorAction(input: unknown): Promise<ColorResult> {
  return startColorAs(await ownActor(), input);
}

export async function nextColorRoundAction(input: unknown): Promise<ColorResult> {
  return nextColorRoundAs(await ownActor(), input);
}

export async function submitColorRoundAction(input: unknown): Promise<ColorResult> {
  const result = await submitColorRoundAs(await ownActor(), input);
  if (result.ok) {
    revalidatePath(PAGE);
    if (result.run.status === "FINISHED") revalidatePath("/app/juegos");
  }
  return result;
}
