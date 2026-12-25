"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireEvaluator } from "@/app/_authz/group";
import { attempt, validInput } from "@/app/_lib/action";
import { formText, idSchema } from "@/app/_lib/form";
import { evaluateAs, evaluationInputSchema, getGroup } from "@/modules/permanence";

// Evaluar a un miembro de un grupo (ADR-028, ADR-036): evaluador dentro de la ventana o ADMIN.

export async function evaluateAction(formData: FormData): Promise<void> {
  const groupId = idSchema.parse(formData.get("groupId"));
  const group = await getGroup(groupId);
  const termId = group?.termId ?? idSchema.parse(formData.get("termId"));
  const back = `/admin/permanencia/evaluaciones?termId=${termId}`;
  const { actor, isAdmin } = await requireEvaluator(termId, back);
  const input = validInput(
    back,
    evaluationInputSchema.safeParse({
      groupId,
      personId: formText(formData, "personId"),
      evaluation: formText(formData, "evaluation"),
      note: formText(formData, "note"),
    }),
    "T-260",
  );
  await attempt(`${back}&grupo=${groupId}`, () => evaluateAs(actor, input, { isAdmin }));
  revalidatePath("/admin/permanencia/evaluaciones");
  redirect(`${back}&guardado=1&grupo=${groupId}`);
}
