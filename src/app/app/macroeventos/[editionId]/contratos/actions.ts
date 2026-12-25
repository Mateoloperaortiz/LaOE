"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { actorContext } from "@/app/_lib/actor";
import { contractRequestSchema, requestContractAs } from "@/modules/finance";
import { requireActor } from "@/modules/identity";
import { requireEditionOfficer } from "@/modules/people";
import { reviewId } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function submitEditionContractAction(
  editionId: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const actor = await requireActor("/app/macroeventos");
  const request = contractRequestSchema.safeParse(raw);
  if (!request.success || !reviewId.safeParse(editionId).success) return { error: t("T-260") };
  try {
    await requireEditionOfficer(actor.personId, editionId, "FINANZAS");
    await requestContractAs(await actorContext(actor), request.data, { editionId });
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/app/macroeventos/${editionId}/contratos`);
  revalidatePath("/admin/avales");
  revalidatePath("/admin/mesa");
  return {};
}
