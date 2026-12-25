"use server";

import "server-only";
import { redirect } from "next/navigation";
import { actorContext } from "@/app/_lib/actor";
import { cuidSchema } from "@/app/_lib/form";
import { sendTemplateTestAs } from "@/modules/comms";
import { requireAdminActor } from "@/modules/identity";

// Vista previa de una plantilla (ADR-038): "Enviarme una prueba" manda la plantilla al correo del
// actor por el mailer transaccional y vuelve con lo que contestó el proveedor.

export async function sendTestAction(formData: FormData): Promise<void> {
  const templateId = cuidSchema.parse(formData.get("templateId"));
  const back = `/admin/plantillas/${templateId}`;
  const actor = await actorContext(await requireAdminActor(back));
  const result = await sendTemplateTestAs(actor, templateId);
  if (!result) {
    redirect(back);
  }
  // La pantalla dice lo que contestó el proveedor (ADR-118).
  const outcome = result.sent ? "prueba" : "pruebaRechazada";
  redirect(`${back}?${outcome}=${encodeURIComponent(result.to)}`);
}
