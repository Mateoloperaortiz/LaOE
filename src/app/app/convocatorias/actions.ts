"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireMemberContext } from "@/app/_lib/actor";
import { idSchema } from "@/app/_lib/form";
import { applyToCallAs, getCall } from "@/modules/crm";
import { answersFromFormData, getFormView } from "@/modules/forms";

// Entra por orden de llegada o queda pendiente del líder (ADR-037).

export async function applyAction(formData: FormData): Promise<void> {
  const callId = idSchema.parse(formData.get("callId"));
  const back = `/app/convocatorias/${callId}`;
  const actor = await requireMemberContext(back);
  const call = await getCall(callId);
  if (!call) {
    redirect("/app/convocatorias");
  }
  const form = call.formId ? await getFormView(call.formId) : null;
  const answers = form ? answersFromFormData(formData, form.parsedFields) : {};
  const { status } = await attempt(back, () => applyToCallAs(actor, callId, answers));
  revalidatePath("/app/convocatorias");
  redirect(`/app/convocatorias?inscrita=${status}&convocatoria=${callId}`);
}
