"use server";

import { redirect } from "next/navigation";
import { formRaw, formText } from "@/app/_lib/form";
import { requireActor } from "@/modules/identity";
import { isPublicId } from "@/modules/participation";
import { submitCheckIn } from "./submit";

export async function checkInAction(formData: FormData): Promise<void> {
  const publicId = formText(formData, "publicId");
  if (!isPublicId(publicId)) redirect("/app");
  const actor = await requireActor(`/a/${publicId}`);
  redirect(
    (await submitCheckIn(actor, {
      publicId,
      code: formRaw(formData, "code"),
      boosterId: formRaw(formData, "boosterId"),
    })) ?? "/app",
  );
}
