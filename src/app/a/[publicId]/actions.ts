"use server";

import { redirect } from "next/navigation";
import { requireActor } from "@/modules/identity";
import { isPublicId } from "@/modules/participation";
import { submitCheckIn } from "./submit";

export async function checkInAction(formData: FormData): Promise<void> {
  const publicId = String(formData.get("publicId") ?? "").trim();
  if (!isPublicId(publicId)) redirect("/app");
  const actor = await requireActor(`/a/${publicId}`);
  redirect(
    (await submitCheckIn(actor, {
      publicId,
      code: String(formData.get("code") ?? ""),
      boosterId: String(formData.get("boosterId") ?? ""),
    })) ?? "/app",
  );
}
