"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireActorContext } from "@/app/_lib/actor";
import { requestApproval } from "@/app/_lib/approval-request";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { creativeRequestSchema, publishCreativeAs, requestCreativeAs } from "@/modules/comms";
import { reviewId } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";

function pathFor(editionId: string) {
  if (!reviewId.safeParse(editionId).success) notFound();
  return `/app/macroeventos/${editionId}/piezas`;
}

export async function submitEditionPieceAction(
  editionId: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const path = pathFor(editionId);
  const actor = await requireActorContext(path);
  const input = creativeRequestSchema.safeParse(raw);
  if (!input.success) return { error: t("T-260") };
  return requestApproval(path, () => requestCreativeAs(actor, { editionId }, input.data));
}

export async function publishEditionPieceAction(data: FormData) {
  const editionId = formText(data, "editionId");
  const path = pathFor(editionId);
  const actor = await requireActorContext(path);
  const piece = reviewId.safeParse(formText(data, "pieceId"));
  if (!piece.success) notFound();
  await attempt(path, () => publishCreativeAs(actor, { editionId }, piece.data));
  revalidatePath(path);
  revalidatePath("/admin/avales");
  redirect(withQuery(path, { guardado: "difusion" }));
}
