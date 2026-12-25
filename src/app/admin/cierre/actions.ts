"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext, requireStepUp } from "@/app/_lib/actor";
import { idSchema } from "@/app/_lib/form";
import { requireAdminActor } from "@/modules/identity";
import { closeTermPointsAs } from "@/modules/participation";

// Cierre de puntos del término (ADR-004, ADR-035): ADMIN con step-up; sin reapertura.

export async function closeTermAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formData.get("termId"));
  const back = `/admin/cierre?termId=${termId}`;
  const actor = await requireAdminActor(back);
  requireStepUp(actor, `${back}&accion=cerrar`);
  try {
    await closeTermPointsAs(await actorContext(actor), termId);
  } catch (error) {
    redirect(`${back}&error=${encodeURIComponent(rejectionMessage(error))}`);
  }
  revalidatePath("/admin/cierre");
  redirect(`${back}&guardado=1`);
}
