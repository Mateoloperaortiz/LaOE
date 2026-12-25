"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt } from "@/app/_lib/action";
import { requireMemberContext } from "@/app/_lib/actor";
import { idSchema } from "@/app/_lib/form";
import { votePollAs } from "@/modules/participation";

// Votar en una consulta de la asamblea (ADR-180): el dominio comprueba la asistencia aprobada, que la
// consulta esté abierta y que sea el primer voto de la persona.

export async function voteAction(formData: FormData): Promise<void> {
  const occasionId = idSchema.parse(formData.get("occasionId"));
  const back = `/app/asamblea/${occasionId}`;
  const actor = await requireMemberContext(back);
  await attempt(back, () =>
    votePollAs(
      actor,
      idSchema.parse(formData.get("pollId")),
      z.coerce.number().int().min(0).parse(formData.get("optionIndex")),
    ),
  );
  revalidatePath(back);
  redirect(`${back}?votado=1`);
}
