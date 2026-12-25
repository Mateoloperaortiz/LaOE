"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { decidesAs } from "@/app/_authz/seats";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formLines, formText } from "@/app/_lib/form";
import { ghRubricInput, saveGhReviewRubricAs } from "@/modules/people";
import { t } from "@/shared/copy";

const PAGE = "/admin/avales";

export async function saveGhRubricAction(data: FormData) {
  const roles = await requireAdminAreaRoles(PAGE);
  if (!decidesAs(roles, "VP_GH")) redirect(PAGE);
  try {
    const input = ghRubricInput.parse({
      kind: formText(data, "kind"),
      revision: Number(formText(data, "revision") || "invalid"),
      criteria: formLines(data, "criteria"),
    });
    await saveGhReviewRubricAs(await actorContext(roles.actor), input);
  } catch (error) {
    return { error: rejectionMessage(error, t("T-5768")) };
  }
  revalidatePath(PAGE);
  return { error: null };
}
