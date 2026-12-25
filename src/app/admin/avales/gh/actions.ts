"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { ghRubricInput, saveGhReviewRubricAs } from "@/modules/people";
import { t } from "@/shared/copy";
import { decidesAs } from "../../_kit/seats";

export async function saveGhRubricAction(data: FormData) {
  const roles = await requireAdminAreaRoles("/admin/avales");
  if (!decidesAs(roles, "VP_GH")) redirect("/admin/avales");
  try {
    const input = ghRubricInput.parse({
      kind: formText(data, "kind"),
      revision: Number(formText(data, "revision") || "invalid"),
      criteria: formText(data, "criteria")
        .split(/\r?\n/)
        .filter((line) => line.trim()),
    });
    await saveGhReviewRubricAs(await actorContext(roles.actor), input);
  } catch (error) {
    return { error: rejectionMessage(error, t("T-5768")) };
  }
  revalidatePath("/admin/avales");
  return { error: null };
}
