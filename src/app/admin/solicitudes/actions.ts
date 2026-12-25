"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formText, idSchema } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { decideRequestAs } from "@/modules/crm";
import { safeNextPath } from "@/modules/identity";

// Bandeja de solicitudes (ADR-037): aprobar ejecuta el comando en la misma transacción; rechazar
// exige motivo. Vuelve a donde estaba (la bandeja o la Persona 360).

export async function decideRequestAction(formData: FormData): Promise<void> {
  const requestId = idSchema.parse(formData.get("requestId"));
  const decision = formText(formData, "decision") === "APPROVED" ? "APPROVED" : "REJECTED";
  const returnTo = safeNextPath(
    formData.get("returnTo"),
    `/admin/solicitudes?solicitud=${requestId}`,
  );
  const actor = await requireAdminContext(returnTo);
  await attempt(returnTo, () =>
    decideRequestAs(actor, requestId, {
      decision,
      reason: formText(formData, "reason") || undefined,
    }),
  );
  revalidatePath("/admin/solicitudes");
  revalidatePath("/admin/personas");
  redirect(withQuery(returnTo, { decidida: decision }));
}
