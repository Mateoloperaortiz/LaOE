"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireGroupOperator } from "@/app/_authz/group";
import { attempt } from "@/app/_lib/action";
import { formText, idSchema } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { decideEntryAs, getCall, setCallStatusAs } from "@/modules/crm";
import { groupJoinBlocker } from "@/modules/permanence";

// Detalle de una convocatoria (ADR-037): el líder del grupo o ADMIN acepta, rechaza o promueve
// inscripciones y abre o cierra la convocatoria. Decidir recibe la convocatoria autorizada y el
// dominio rechaza una inscripción de otra (ADR-072).

function back(callId: string, extra: Record<string, string> = {}): string {
  return withQuery(`/admin/convocatorias/${callId}`, extra);
}

async function operatorOf(callId: string) {
  const call = await getCall(callId);
  if (!call) {
    redirect("/admin/convocatorias");
  }
  return (await requireGroupOperator(call.groupId, back(callId))).actor;
}

export async function decideEntryAction(formData: FormData): Promise<void> {
  const callId = idSchema.parse(formData.get("callId"));
  const entryId = idSchema.parse(formData.get("entryId"));
  const status = formText(formData, "status") === "ACCEPTED" ? "ACCEPTED" : "REJECTED";
  const actor = await operatorOf(callId);
  // crm pregunta y permanence responde si el grupo admite a la persona (ADR-116).
  await attempt(back(callId), () =>
    decideEntryAs(actor, callId, entryId, status, formText(formData, "note") || undefined, {
      joinBlocker: groupJoinBlocker,
    }),
  );
  revalidatePath(`/admin/convocatorias/${callId}`);
  redirect(back(callId, { decidida: status }));
}

export async function setStatusAction(formData: FormData): Promise<void> {
  const callId = idSchema.parse(formData.get("callId"));
  const status = formText(formData, "status") === "OPEN" ? "OPEN" : "CLOSED";
  const actor = await operatorOf(callId);
  await setCallStatusAs(actor, callId, status);
  revalidatePath(`/admin/convocatorias/${callId}`);
  redirect(back(callId, { guardado: "1" }));
}
