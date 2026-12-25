"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { actorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { creativeRequestSchema, publishCreativeAs, requestCreativeAs } from "@/modules/comms";
import { requireActor } from "@/modules/identity";
import { reviewId } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

function pathFor(editionId: string) {
  if (!reviewId.safeParse(editionId).success) notFound();
  return `/app/macroeventos/${editionId}/piezas`;
}

export async function submitEditionPieceAction(
  editionId: string,
  raw: unknown,
): Promise<{ error?: string }> {
  const path = pathFor(editionId);
  const actor = await requireActor(path);
  const input = creativeRequestSchema.safeParse(raw);
  if (!input.success) return { error: t("T-260") };
  try {
    await requestCreativeAs(await actorContext(actor), { editionId }, input.data);
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
  revalidatePath(path);
  revalidatePath("/admin/avales");
  revalidatePath("/admin/mesa");
  return {};
}

export async function publishEditionPieceAction(data: FormData) {
  const editionId = formText(data, "editionId");
  const path = pathFor(editionId);
  const actor = await requireActor(path);
  const piece = reviewId.safeParse(formText(data, "pieceId"));
  if (!piece.success) notFound();
  try {
    await publishCreativeAs(await actorContext(actor), { editionId }, piece.data);
  } catch (error) {
    if (error instanceof DomainError) redirect(withQuery(path, { error: error.message }));
    throw error;
  }
  revalidatePath(path);
  revalidatePath("/admin/avales");
  redirect(withQuery(path, { guardado: "difusion" }));
}
