"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rejectionMessage } from "@/app/_lib/action";
import { requireActorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { requestCandidacyAs } from "@/modules/people";

export async function requestCandidacyAction(data: FormData) {
  const page = "/app/comites";
  const actor = await requireActorContext(page);
  try {
    await requestCandidacyAs(actor, {
      termId: formText(data, "termId"),
      committeeId: formText(data, "committeeId"),
      roleCode: formText(data, "roleCode"),
    });
  } catch (error) {
    redirect(`${withQuery(page, { error: rejectionMessage(error) })}#postulaciones`);
  }
  revalidatePath(page);
  revalidatePath("/admin", "layout");
  redirect(`${withQuery(page, { guardado: "1" })}#postulaciones`);
}
