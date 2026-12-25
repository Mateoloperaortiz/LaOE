"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, firstIssue, validInput } from "@/app/_lib/action";
import { requireAdminContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  boostCampaignInputSchema,
  cancelBoostCampaignAs,
  createBoostCampaignsAs,
} from "@/modules/participation";
import { bogotaInputToUtc } from "@/shared/lib/dates";

// Campañas de puntos (ADR-067): una fila por objetivo, ventana en hora de Bogotá.

const BACK = "/admin/gamificacion/campanas";

const ID = /^[a-z0-9-]+$/i;

/** La lista de campañas, en el semestre del formulario si trae uno. */
function termBack(formData: FormData): string {
  const termId = formText(formData, "termId");
  return ID.test(termId) ? `${BACK}?termId=${termId}` : BACK;
}

export async function createCampaignAction(formData: FormData): Promise<void> {
  const back = termBack(formData);
  const actor = await requireAdminContext(back);
  const startsRaw = formText(formData, "startsAt");
  const endsRaw = formText(formData, "endsAt");
  const input = validInput(
    back,
    boostCampaignInputSchema.safeParse({
      name: formText(formData, "name"),
      percent: formText(formData, "percent"),
      challengeIds: formData.getAll("challengeIds"),
      occasionIds: formData.getAll("occasionIds"),
      startsAt: startsRaw ? bogotaInputToUtc(startsRaw) : "",
      endsAt: endsRaw ? bogotaInputToUtc(endsRaw) : "",
    }),
    firstIssue,
  );
  await attempt(back, () => createBoostCampaignsAs(actor, input));
  revalidatePath(BACK);
  redirect(withQuery(back, { guardado: "1" }));
}

export async function cancelCampaignAction(formData: FormData): Promise<void> {
  const id = z.string().regex(ID).parse(formData.get("id"));
  const back = termBack(formData);
  const actor = await requireAdminContext(back);
  await attempt(back, () => cancelBoostCampaignAs(actor, id));
  revalidatePath(BACK);
  redirect(withQuery(back, { guardado: "1" }));
}
