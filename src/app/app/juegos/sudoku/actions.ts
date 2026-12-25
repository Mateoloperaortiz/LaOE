"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { requireActorContext } from "@/app/_lib/actor";
import {
  abandonSudokuAs,
  finishSudokuAs,
  type SudokuResult,
  type SudokuStartResult,
  startSudokuAs,
} from "@/modules/participation";
import { revalidateGame } from "../revalidate";

// El navegador manda partida, cuadrícula y requestId; el dominio compara con la solución que guarda.

async function ownActor() {
  const actor = await requireActorContext("/app/juegos/sudoku");
  return actor;
}

export async function startSudokuAction(input: unknown): Promise<SudokuStartResult> {
  return startSudokuAs(await ownActor(), input);
}

export async function finishSudokuAction(input: unknown): Promise<SudokuResult> {
  const result = await finishSudokuAs(await ownActor(), input);
  if (result.ok) {
    revalidateGame("/app/juegos/sudoku", result.run.points);
  }
  return result;
}

export async function abandonSudokuAction(input: unknown): Promise<SudokuResult> {
  const result = await abandonSudokuAs(await ownActor(), input);
  if (result.ok) {
    revalidatePath("/app/juegos/sudoku");
  }
  return result;
}
