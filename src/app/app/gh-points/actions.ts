"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rejectionMessage } from "@/app/_lib/action";
import { requireMemberContext } from "@/app/_lib/actor";
import { boundedIdSchema } from "@/app/_lib/form";
import { claimThresholdRewardAs } from "@/modules/participation";

const BACK = "/app/gh-points";

export async function claimRewardAction(formData: FormData): Promise<void> {
  const actor = await requireMemberContext(BACK);
  const rewardId = boundedIdSchema.parse(formData.get("rewardId"));
  try {
    await claimThresholdRewardAs(actor, rewardId);
  } catch (error) {
    redirect(`${BACK}?recompensa_error=${encodeURIComponent(rejectionMessage(error))}#recompensas`);
  }
  revalidatePath(BACK);
  redirect(`${BACK}?recompensa=1#recompensas`);
}
