"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireMemberContext } from "@/app/_lib/actor";
import { boundedIdSchema, formRaw, idSchema } from "@/app/_lib/form";
import { deleteApplauseAs, giveApplauseAs } from "@/modules/participation";

// Aplaudir y borrar un aplauso propio desde el muro del comité (ADR-176): el dominio comprueba que las
// dos personas sean del comité en el semestre y el tope del día.

/** El muro que nombra el formulario y quien escribe en él. */
async function wallForm(formData: FormData) {
  const wall = `/app/comites/${idSchema.parse(formData.get("slug"))}/muro`;
  return { wall, actor: await requireMemberContext(wall) };
}

export async function applaudAction(formData: FormData): Promise<void> {
  const { wall, actor } = await wallForm(formData);
  await attempt(wall, () =>
    giveApplauseAs(actor, {
      toPersonId: boundedIdSchema.parse(formData.get("toPersonId")),
      committeeId: boundedIdSchema.parse(formData.get("committeeId")),
      message: formRaw(formData, "message"),
    }),
  );
  revalidatePath(wall);
  redirect(`${wall}?aplauso=1`);
}

export async function deleteApplauseAction(formData: FormData): Promise<void> {
  const { wall, actor } = await wallForm(formData);
  await attempt(wall, () => deleteApplauseAs(actor, boundedIdSchema.parse(formData.get("id"))));
  revalidatePath(wall);
  redirect(wall);
}
