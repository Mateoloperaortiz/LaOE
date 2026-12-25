"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { getMemberActor } from "@/modules/identity";
import { claimRewardAs } from "@/modules/participation";

// Reclamar una recompensa por umbral (ADR-177 regla 2): no gasta puntos; deja la entrega pendiente.

const BACK = "/app/gh-points";

export async function claimRewardAction(formData: FormData): Promise<void> {
  const actor = await getMemberActor();
  if (!actor) redirect(`/ingresar?next=${encodeURIComponent(BACK)}`);
  const rewardId = z.string().min(1).max(64).parse(formData.get("rewardId"));
  try {
    await claimRewardAs(await actorContext(actor), rewardId);
  } catch (error) {
    redirect(`${BACK}?recompensa_error=${encodeURIComponent(rejectionMessage(error))}#recompensas`);
  }
  revalidatePath(BACK);
  redirect(`${BACK}?recompensa=1#recompensas`);
}
