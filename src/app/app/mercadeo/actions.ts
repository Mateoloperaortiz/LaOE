"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireActorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  leaveCreativeFeedbackAs,
  recordMarketingCheckinAs,
  recordTrainingAs,
} from "@/modules/comms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function leaveFeedbackAction(form: FormData) {
  const path = "/app/mercadeo";
  const actor = await requireActorContext(path);
  await attempt(
    path,
    () =>
      leaveCreativeFeedbackAs(actor, {
        id: formText(form, "id"),
        pieceId: formText(form, "piece"),
        body: formText(form, "body"),
      }),
    t("T-260"),
  );
  revalidatePath(path);
  redirect(`${path}?guardado=1`);
}

export async function recordTrainingAction(form: FormData) {
  const path = "/app/mercadeo";
  const actor = await requireActorContext(path);
  const personId = formText(form, "person");
  const day = formText(form, "day");
  const kind = formText(form, "kind");
  await attempt(
    withQuery(path, { persona: personId }),
    async () => {
      const ctx = actor;
      if (kind === "workshop")
        await recordTrainingAs(ctx, {
          personId,
          day,
          workshop: Number(formText(form, "workshop")),
        });
      else if (kind === "meeting")
        await recordMarketingCheckinAs(ctx, {
          personId,
          day,
          agreement: formText(form, "agreement"),
        });
      else throw new DomainError(t("T-260"));
    },
    t("T-260"),
  );
  revalidatePath(path);
  redirect(`${withQuery(path, { persona: personId, formacion: "1" })}#formacion`);
}
