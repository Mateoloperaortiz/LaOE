"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { idSchema } from "@/app/_lib/form";
import { seedWorkCommitteesAs } from "@/modules/permanence";
import { getTerm } from "@/modules/terms";

// Sembrar los comités de trabajo del término (ADR-036): ADMIN; idempotente por código.

export async function seedWorkCommitteesAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formData.get("termId"));
  const back = `/admin/permanencia/grupos?termId=${termId}`;
  const actor = await requireAdminContext(back);
  const created = await attempt(back, () => seedWorkCommitteesAs(actor, termId));
  const term = await getTerm(termId);
  revalidatePath("/admin/permanencia/grupos");
  redirect(`${back}&sembrados=${created}&termino=${encodeURIComponent(term?.code ?? "")}`);
}
