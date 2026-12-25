"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { formOptional, formText } from "@/app/_lib/form";
import { safeBack, withQuery } from "@/app/_lib/search";
import {
  assignFinanceCompanionAs,
  QUOTE_FEEDBACK,
  recordSupplierNoteAs,
  reviewQuoteAs,
  SUPPLIER_ASPECTS,
  SUPPLIER_EXPERIENCES,
  sendQuoteAs,
} from "@/modules/finance";
import { t } from "@/shared/copy";
import { QUOTES_PATH, requireQuotesActor } from "./access";

/** `to` es a dónde sigue si sale bien; sin él, a donde estaba. */
async function run(
  form: FormData,
  { saved, invalid, to }: { saved: string; invalid: string; to?: string },
  work: () => Promise<unknown>,
) {
  const back = safeBack(formText(form, "back"), QUOTES_PATH, QUOTES_PATH);
  await attempt(back, work, invalid);
  revalidatePath(QUOTES_PATH);
  redirect(withQuery(to ?? back, { guardado: saved }));
}

export async function sendQuoteAction(requestId: string, form: FormData) {
  const { actor, grants } = await requireQuotesActor();
  const committeeId = formText(form, "committeeId");
  await run(
    form,
    { saved: "quote", invalid: t("T-5698"), to: withQuery(QUOTES_PATH, { comite: committeeId }) },
    async () =>
      sendQuoteAs(
        await actorContext(actor),
        {
          requestId,
          committeeId,
          previousId: formOptional(form, "previousId"),
          eventId: formText(form, "eventId"),
          lineId: formText(form, "lineId"),
          supplier: formText(form, "supplier"),
          amount: formText(form, "amount"),
          concept: formText(form, "concept"),
          supportUrl: formText(form, "supportUrl"),
        },
        grants,
      ),
  );
}

export async function reviewQuoteAction(form: FormData) {
  const { actor } = await requireQuotesActor();
  await run(form, { saved: "review", invalid: t("T-5714") }, async () =>
    reviewQuoteAs(await actorContext(actor), {
      committeeId: formText(form, "committeeId"),
      quoteId: formText(form, "quoteId"),
      feedback: z.enum(QUOTE_FEEDBACK).parse(formText(form, "feedback")),
      note: formText(form, "note"),
    }),
  );
}

export async function assignCompanionAction(form: FormData) {
  const { actor } = await requireQuotesActor();
  await run(
    form,
    { saved: "companion", invalid: t("T-5696"), to: withQuery(QUOTES_PATH, { vista: "caf" }) },
    async () =>
      assignFinanceCompanionAs(
        await actorContext(actor),
        formText(form, "committeeId"),
        formText(form, "personId") || null,
      ),
  );
}

export async function supplierNoteAction(requestId: string, form: FormData) {
  const { actor } = await requireQuotesActor();
  await run(
    form,
    {
      saved: "supplier",
      invalid: t("T-5713"),
      to: withQuery(QUOTES_PATH, { vista: "proveedores" }),
    },
    async () =>
      recordSupplierNoteAs(await actorContext(actor), {
        requestId,
        supplier: formText(form, "supplier"),
        service: formText(form, "service"),
        occurredOn: formText(form, "occurredOn"),
        aspect: z.enum(SUPPLIER_ASPECTS).parse(formText(form, "aspect")),
        experience: z.enum(SUPPLIER_EXPERIENCES).parse(formText(form, "experience")),
        note: formText(form, "note"),
      }),
  );
}
