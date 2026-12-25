"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { actorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  authorizeEditionBudgetAs,
  decideEditionRequestAs,
  payEditionPurchaseAs,
  proposeEditionBudgetAs,
  requestEditionPurchaseAs,
} from "@/modules/finance";
import { requireActor } from "@/modules/identity";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function editionFinanceAction(form: FormData) {
  const base = "/app/macroeventos";
  const who = await requireActor(base);
  const actor = await actorContext(who);
  const read = (key: string) => formText(form, key);
  const editionId = read("edition");
  const path = /^[a-z][a-z0-9]{10,32}$/.test(editionId)
    ? `${base}/${editionId}/presupuesto`
    : `${base}?revision=1`;
  const id = read("id");
  try {
    switch (read("operation")) {
      case "propose": {
        const amounts = form.getAll("amount");
        await proposeEditionBudgetAs(actor, {
          id,
          editionId,
          lines: form
            .getAll("name")
            .map((name, i) => ({ name: String(name), amount: String(amounts[i]) })),
        });
        break;
      }
      case "buy":
        await requestEditionPurchaseAs(actor, {
          id,
          budgetId: read("budget"),
          line: read("line"),
          amount: read("amount"),
          title: read("title"),
          prerequest: read("prerequest"),
        });
        break;
      case "pay":
        await payEditionPurchaseAs(actor, id, read("day"));
        break;
      case "authorize":
        await authorizeEditionBudgetAs(actor, id, read("day"));
        break;
      case "review": {
        const kind = read("kind"),
          decision = read("decision");
        if (
          (kind !== "purchase" && kind !== "budget") ||
          (decision !== "APPROVED" && decision !== "REJECTED")
        )
          throw new DomainError(t("T-260"));
        await decideEditionRequestAs(actor, kind, id, { decision, note: read("note") });
        break;
      }
      default:
        throw new DomainError(t("T-260"));
    }
  } catch (error) {
    if (error instanceof DomainError || error instanceof ZodError)
      redirect(
        withQuery(path, { error: error instanceof DomainError ? error.message : t("T-6052") }),
      );
    throw error;
  }
  revalidatePath(base, "layout");
  revalidatePath("/admin/mesa");
  redirect(withQuery(path, { guardado: "1" }));
}
