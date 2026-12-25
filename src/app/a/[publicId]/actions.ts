"use server";

import { redirect } from "next/navigation";
import { formRaw, formText } from "@/app/_lib/form";
import { submitCheckIn } from "@/app/_lib/submit-check-in";
import { requireActor } from "@/modules/identity";
import { isPublicId } from "@/shared/lib/occasion-public-id";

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
