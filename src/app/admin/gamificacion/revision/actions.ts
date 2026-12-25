"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext, requireStepUp } from "@/app/_lib/actor";
import { formText, idSchema } from "@/app/_lib/form";
import { safeBack, withQuery } from "@/app/_lib/search";
import { requireAdminActor } from "@/modules/identity";
import { annulParticipationAs, reviewParticipationAs } from "@/modules/participation";

// Revisión de evidencias y anulación de premios (ADR-067): solo ADMIN; anular un premio entregado
// exige step-up (T-2586).

function reviewBack(formData: FormData): string {
  return safeBack(formText(formData, "back"), "/admin", "/admin/gamificacion/revision");
}

export async function reviewAction(formData: FormData): Promise<void> {
  const participationId = idSchema.parse(formData.get("participationId"));
  const decision = z.enum(["APPROVE", "REJECT"]).parse(formData.get("decision"));
  const back = reviewBack(formData);
  const actor = await requireAdminActor(back);
  try {
    await reviewParticipationAs(await actorContext(actor), {
      participationId,
      decision,
      reason: formText(formData, "reason") || null,
    });
  } catch (error) {
    redirect(withQuery(back, { error: rejectionMessage(error) }));
  }
  revalidatePath("/admin/gamificacion");
  redirect(withQuery(back, { guardado: "1" }));
}

export async function annulAction(formData: FormData): Promise<void> {
  const participationId = idSchema.parse(formData.get("participationId"));
  const back = reviewBack(formData);
  const actor = await requireAdminActor(back);
  requireStepUp(actor, withQuery(back, { accion: "anular", participationId }));
  try {
    await annulParticipationAs(
      await actorContext(actor),
      participationId,
      formText(formData, "reason"),
    );
  } catch (error) {
    redirect(withQuery(back, { error: rejectionMessage(error) }));
  }
  revalidatePath("/admin/gamificacion");
  redirect(withQuery(back, { guardado: "1" }));
}
