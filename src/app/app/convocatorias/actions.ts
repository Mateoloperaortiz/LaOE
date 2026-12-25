"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireMemberContext } from "@/app/_lib/actor";
import { idSchema } from "@/app/_lib/form";
import { applyToCallAs, getCall } from "@/modules/crm";
import { answersFromFormData, getFormView } from "@/modules/forms";
import { groupJoinBlocker, listGroupIdsOf } from "@/modules/permanence";

// "Me apunto" (ADR-037): valida las respuestas del formulario de la convocatoria si lo tiene y
// entra por orden de llegada o queda pendiente del líder. Si la persona ya está en el grupo, no
// aplica.

export async function applyAction(formData: FormData): Promise<void> {
  const callId = idSchema.parse(formData.get("callId"));
  const actor = await requireMemberContext(`/app/convocatorias/${callId}`);
  const call = await getCall(callId);
  if (!call) {
    redirect("/app/convocatorias");
  }
  const form = call.formId ? await getFormView(call.formId) : null;
  const answers = form ? answersFromFormData(formData, form.parsedFields) : {};
  const groups = await listGroupIdsOf(actor.personId);
  await attempt(`/app/convocatorias/${callId}`, async () => {
    const result = await applyToCallAs(actor, callId, answers, {
      inGroup: groups.includes(call.groupId),
      joinBlocker: groupJoinBlocker,
    });
    revalidatePath("/app/convocatorias");
    redirect(`/app/convocatorias?inscrita=${result.status}&convocatoria=${callId}`);
  });
}
