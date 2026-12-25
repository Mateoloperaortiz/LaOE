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

export async function startColorAction(input: unknown): Promise<ColorResult> {
  return startColorAs(await requireActorContext(PAGE), input);
}

export async function nextColorRoundAction(input: unknown): Promise<ColorResult> {
  return nextColorRoundAs(await requireActorContext(PAGE), input);
}

export async function submitColorRoundAction(input: unknown): Promise<ColorResult> {
  const result = await submitColorRoundAs(await requireActorContext(PAGE), input);
  if (result.ok) {
    revalidatePath(PAGE);
    if (result.run.status === "FINISHED") revalidatePath("/app/juegos");
  }
  return result;
}
