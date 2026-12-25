"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminContext } from "@/app/_lib/actor";
import { seedWorkCommitteesAs } from "@/modules/permanence";
import { getTerm } from "@/modules/terms";
import { redirectRejected } from "../_lib/rejected";

// Sembrar los comités de trabajo del término (ADR-036): ADMIN; idempotente por código.

const idSchema = z.string().regex(/^[a-z0-9-]+$/);

export async function seedWorkCommitteesAction(formData: FormData): Promise<void> {
  const termId = idSchema.parse(formData.get("termId"));
  const back = `/admin/permanencia/grupos?termId=${termId}`;
  const actor = await requireAdminContext(back);
  let created = 0;
  try {
    created = await seedWorkCommitteesAs(actor, termId);
  } catch (error) {
    redirectRejected(back, error);
  }
  const term = await getTerm(termId);
  revalidatePath("/admin/permanencia/grupos");
  redirect(`${back}&sembrados=${created}&termino=${encodeURIComponent(term?.code ?? "")}`);
}
