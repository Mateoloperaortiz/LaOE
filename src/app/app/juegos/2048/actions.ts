"use server";

import "server-only";
import { actorContext } from "@/app/_lib/actor";
import { requireActor } from "@/modules/identity";
import {
  finishGame2048As,
  type Game2048Result,
  type Game2048StartResult,
  startGame2048As,
} from "@/modules/participation";
import { revalidateGame } from "../revalidate";

// El navegador manda partida, movimientos y requestId; nunca un puntaje. El dominio rejuega.

async function ownActor() {
  const actor = await requireActor("/app/juegos/2048");
  return await actorContext(actor);
}

export async function startGame2048Action(input: unknown): Promise<Game2048StartResult> {
  return startGame2048As(await ownActor(), input);
}

export async function finishGame2048Action(input: unknown): Promise<Game2048Result> {
  const result = await finishGame2048As(await ownActor(), input);
  if (result.ok) {
    revalidateGame("/app/juegos/2048", result.run.points);
  }
  return result;
}
