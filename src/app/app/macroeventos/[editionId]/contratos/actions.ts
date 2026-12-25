"use server";

import "server-only";
import { requireActorContext } from "@/app/_lib/actor";
import { requestApproval } from "@/app/_lib/approval-request";
import { contractRequestSchema, requestContractAs } from "@/modules/finance";
import { requireEditionOfficer } from "@/modules/people";
import { reviewId } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";

export async function submitEditionContractAction(
  editionId: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const actor = await requireActorContext("/app/macroeventos");
  const request = contractRequestSchema.safeParse(raw);
  if (!request.success || !reviewId.safeParse(editionId).success) return { error: t("T-260") };
  return requestApproval(`/app/macroeventos/${editionId}/contratos`, async () => {
    await requireEditionOfficer(actor.personId, editionId, "FINANZAS");
    await requestContractAs(actor, request.data, { editionId });
  });
}
