"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formOptional, formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import { createBrandCommitmentAs, updateBrandCommitmentAs } from "@/modules/crm";
import { requireActor } from "@/modules/identity";
import { t } from "@/shared/copy";

const path = "/app/marcas";

export async function registerBrandAction(_previous: string, data: FormData): Promise<string> {
  const actor = await requireActor(path);
  let id: string;
  try {
    id = await createBrandCommitmentAs(await actorContext(actor), {
      id: formText(data, "id"),
      committeeId: formText(data, "committeeId"),
      brand: formText(data, "brand"),
      title: formText(data, "title"),
      channel: formText(data, "channel"),
      contractId: formOptional(data, "contractId"),
      agreementRef: formOptional(data, "agreementRef"),
      signedOn: formOptional(data, "signedOn"),
      dueOn: formText(data, "dueOn"),
      freeRein: data.has("freeRein"),
      requirements: formText(data, "requirements"),
      marketingId: formText(data, "marketingId"),
      liaisonId: formText(data, "liaisonId"),
    });
  } catch (error) {
    return rejectionMessage(error, t("T-260"));
  }
  revalidatePath(path);
  redirect(withQuery(path, { id, guardado: "alta" }));
}

export async function updateBrandAction(data: FormData) {
  const actor = await requireActor(path);
  const id = formText(data, "id");
  try {
    await updateBrandCommitmentAs(await actorContext(actor), {
      id,
      revision: formOptional(data, "revision"),
      kind: formText(data, "kind"),
      body: formText(data, "body"),
      evidenceUrl: formOptional(data, "evidenceUrl"),
      creativeId: formOptional(data, "creativeId"),
    });
  } catch (error) {
    redirect(withQuery(path, { id, error: rejectionMessage(error, t("T-260")) }));
  }
  revalidatePath(path);
  redirect(withQuery(path, { id, guardado: "cambio" }));
}
