"use server";

import "server-only";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { requireAdminForAction } from "@/app/admin/_kit/admin-action";
import { sendTemplateTestAs } from "@/modules/comms";

// Vista previa de una plantilla (ADR-038): "Enviarme una prueba" manda la plantilla al correo del
// actor por el mailer transaccional y vuelve con lo que contestó el proveedor.

const idSchema = z.string().regex(/^[a-z0-9]+$/);

export async function sendTestAction(formData: FormData): Promise<void> {
  const templateId = idSchema.parse(formData.get("templateId"));
  const back = `/admin/plantillas/${templateId}`;
  const actor = await requireAdminForAction(back);
  const result = await sendTemplateTestAs(await actorContext(actor), templateId);
  if (!result) {
    redirect(back);
  }
  // La pantalla dice lo que contestó el proveedor (ADR-118).
  const outcome = result.sent ? "prueba" : "pruebaRechazada";
  redirect(`${back}?${outcome}=${encodeURIComponent(result.to)}`);
}
