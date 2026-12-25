"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { actorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { ghRubricInput, saveGhReviewRubricAs } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function saveGhRubricAction(data: FormData) {
  const roles = await requireAdminAreaRoles("/admin/avales");
  if (!roles.boardSeats.some(({ seat }) => seat === "VP_GH")) redirect("/admin/avales");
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
    if (error instanceof DomainError) return { error: error.message };
    if (error instanceof ZodError) return { error: t("T-5768") };
    throw error;
  }
  revalidatePath("/admin/avales");
  return { error: null };
}
