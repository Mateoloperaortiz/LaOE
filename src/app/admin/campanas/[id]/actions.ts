"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext, requireStepUp } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { cancelCampaignAs, scheduleCampaignAs, sendTemplateTestAs } from "@/modules/comms";
import { requireAdminActor } from "@/modules/identity";
import { bogotaInputToUtc, LOCAL_INPUT } from "@/shared/lib/dates";

// Detalle de una campaña (ADR-038): programar y enviar ahora exigen ADMIN con step-up; cancelar y
// la prueba al propio correo solo ADMIN.

const idSchema = z.string().regex(/^[a-z0-9]+$/);

function back(id: string, extra: Record<string, string> = {}): string {
  return withQuery(`/admin/campanas/${id}`, extra);
}

/** ADMIN con el paso de seguridad reciente; al confirmarlo vuelve al panel de `action`. */
async function requireAdminWithStepUp(id: string, action: string) {
  const actor = await requireAdminActor(back(id));
  requireStepUp(actor, back(id, { accion: action }));
  return actor;
}

async function finish(id: string, saved: string, command: () => Promise<unknown>): Promise<never> {
  try {
    await command();
  } catch (error) {
    redirect(back(id, { error: rejectionMessage(error) }));
  }
  revalidatePath(`/admin/campanas/${id}`);
  redirect(back(id, { guardado: saved }));
}

export async function scheduleAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("campaignId"));
  const when = formText(formData, "scheduledAt");
  const actor = await requireAdminWithStepUp(id, "programar");
  if (!LOCAL_INPUT.test(when)) {
    redirect(back(id, { error: "fecha" }));
  }
  await finish(id, "programada", async () =>
    scheduleCampaignAs(await actorContext(actor), id, bogotaInputToUtc(when)),
  );
}

export async function sendNowAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("campaignId"));
  const actor = await requireAdminWithStepUp(id, "enviar");
  await finish(id, "enviando", async () =>
    scheduleCampaignAs(await actorContext(actor), id, new Date()),
  );
}

export async function cancelAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("campaignId"));
  const actor = await requireAdminActor(back(id));
  await finish(id, "cancelada", async () => cancelCampaignAs(await actorContext(actor), id));
}

export async function sendTestFromCampaignAction(formData: FormData): Promise<void> {
  const id = idSchema.parse(formData.get("campaignId"));
  const templateId = idSchema.parse(formData.get("templateId"));
  const actor = await requireAdminActor(back(id));
  const result = await sendTemplateTestAs(await actorContext(actor), templateId);
  if (!result) {
    redirect(back(id));
  }
  // La pantalla dice lo que contestó el proveedor (ADR-118).
  redirect(back(id, result.sent ? { prueba: result.to } : { pruebaRechazada: result.to }));
}
