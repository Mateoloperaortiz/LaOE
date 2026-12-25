"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError, z } from "zod";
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
import { DomainError } from "@/shared/lib/errors";
import { base, financeAccess } from "./access";

async function run(
  form: FormData,
  success: string,
  code: string,
  invalid: string,
  work: () => Promise<unknown>,
) {
  const back = safeBack(formText(form, "back"), base, base);
  try {
    await work();
  } catch (error) {
    if (!(error instanceof DomainError || error instanceof ZodError)) throw error;
    redirect(withQuery(back, { error: error instanceof DomainError ? error.message : invalid }));
  }
  revalidatePath(base);
  redirect(withQuery(success, { guardado: code }));
}

export async function sendQuoteAction(requestId: string, form: FormData) {
  const { actor, grants } = await financeAccess();
  const committeeId = formText(form, "committeeId");
  await run(form, withQuery(base, { comite: committeeId }), "quote", t("T-5698"), async () =>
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
  const { actor } = await financeAccess();
  await run(form, safeBack(formText(form, "back"), base, base), "review", t("T-5714"), async () =>
    reviewQuoteAs(await actorContext(actor), {
      committeeId: formText(form, "committeeId"),
      quoteId: formText(form, "quoteId"),
      feedback: z.enum(QUOTE_FEEDBACK).parse(formText(form, "feedback")),
      note: formText(form, "note"),
    }),
  );
}

export async function assignCompanionAction(form: FormData) {
  const { actor } = await financeAccess();
  await run(form, withQuery(base, { vista: "caf" }), "companion", t("T-5696"), async () =>
    assignFinanceCompanionAs(
      await actorContext(actor),
      formText(form, "committeeId"),
      formText(form, "personId") || null,
    ),
  );
}

export async function supplierNoteAction(requestId: string, form: FormData) {
  const { actor } = await financeAccess();
  await run(form, withQuery(base, { vista: "proveedores" }), "supplier", t("T-5713"), async () =>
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
