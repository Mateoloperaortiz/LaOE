"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  leaveCreativeFeedbackAs,
  recordMarketingCheckinAs,
  recordTrainingAs,
} from "@/modules/comms";
import { requireActor } from "@/modules/identity";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function leaveFeedbackAction(form: FormData) {
  const path = "/app/mercadeo";
  const actor = await requireActor(path);
  try {
    await leaveCreativeFeedbackAs(await actorContext(actor), {
      id: formText(form, "id"),
      pieceId: formText(form, "piece"),
      body: formText(form, "body"),
    });
  } catch (error) {
    if (error instanceof DomainError || error instanceof ZodError)
      redirect(
        path +
          "?error=" +
          encodeURIComponent(error instanceof DomainError ? error.message : t("T-260")),
      );
    throw error;
  }
  revalidatePath(path);
  redirect(`${path}?guardado=1`);
}

export async function recordTrainingAction(form: FormData) {
  const path = "/app/mercadeo";
  const actor = await requireActor(path);
  const personId = formText(form, "person");
  const day = formText(form, "day");
  const kind = formText(form, "kind");
  try {
    const ctx = await actorContext(actor);
    if (kind === "workshop")
      await recordTrainingAs(ctx, { personId, day, workshop: Number(formText(form, "workshop")) });
    else if (kind === "meeting")
      await recordMarketingCheckinAs(ctx, {
        personId,
        day,
        agreement: formText(form, "agreement"),
      });
    else throw new DomainError(t("T-260"));
  } catch (error) {
    if (error instanceof DomainError || error instanceof ZodError)
      redirect(
        withQuery(path, {
          persona: personId,
          error: error instanceof DomainError ? error.message : t("T-260"),
        }),
      );
    throw error;
  }
  revalidatePath(path);
  redirect(`${withQuery(path, { persona: personId, formacion: "1" })}#formacion`);
}
