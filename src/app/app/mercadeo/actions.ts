"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { requireActorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  leaveCreativeFeedbackAs,
  recordMarketingMeetingAs,
  recordTrainingAs,
} from "@/modules/comms";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

const PAGE = "/app/mercadeo";

export async function leaveFeedbackAction(form: FormData) {
  const actor = await requireActorContext(PAGE);
  await attempt(
    PAGE,
    () =>
      leaveCreativeFeedbackAs(actor, {
        id: formText(form, "id"),
        pieceId: formText(form, "piece"),
        body: formText(form, "body"),
      }),
    t("T-260"),
  );
  revalidatePath(PAGE);
  redirect(withQuery(PAGE, { guardado: "1" }));
}

export async function recordTrainingAction(form: FormData) {
  const actor = await requireActorContext(PAGE);
  const personId = formText(form, "person");
  const day = formText(form, "day");
  const kind = formText(form, "kind");
  const back = withQuery(PAGE, { persona: personId });
  await attempt(
    back,
    async () => {
      if (kind === "workshop") {
        const workshop = Number(formText(form, "workshop"));
        await recordTrainingAs(actor, { personId, day, workshop });
      } else if (kind === "meeting") {
        const agreement = formText(form, "agreement");
        await recordMarketingMeetingAs(actor, { personId, day, agreement });
      } else throw new DomainError(t("T-260"));
    },
    t("T-260"),
  );
  revalidatePath(PAGE);
  redirect(withQuery(`${back}#formacion`, { formacion: "1" }));
}
