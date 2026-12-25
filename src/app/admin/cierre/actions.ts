"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { actorContext, requireStepUp } from "@/app/_lib/actor";
import { idSchema } from "@/app/_lib/form";
import { requireAdminActor } from "@/modules/identity";
import { closeTermPointsAs } from "@/modules/participation";
import { assertNothingInPlay } from "@/modules/predictions";

// El cierre de puntos no tiene reapertura (ADR-004, ADR-035).

export async function closeTermAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formData.get("termId"));
  const back = `/admin/cierre?termId=${termId}`;
  const actor = await requireAdminActor(back);
  requireStepUp(actor, `${back}&accion=cerrar`);
  await attempt(back, async () =>
    closeTermPointsAs(await actorContext(actor), termId, assertNothingInPlay),
  );
  revalidatePath("/admin/cierre");
  redirect(`${back}&guardado=1`);
}
