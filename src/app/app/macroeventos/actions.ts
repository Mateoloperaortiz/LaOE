"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt } from "@/app/_lib/action";
import { type CommandActor, requireActorContext } from "@/app/_lib/actor";
import { formText } from "@/app/_lib/form";
import { withQuery } from "@/app/_lib/search";
import {
  authorizeEditionBudgetAs,
  decideEditionRequestAs,
  payEditionPurchaseAs,
  proposeEditionBudgetAs,
  requestEditionPurchaseAs,
} from "@/modules/finance";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

const BASE = "/app/macroeventos";

/** Un paso del presupuesto de una edición: proponerlo, comprar, pagar, autorizar o revisar. */
async function runOperation(actor: CommandActor, editionId: string, form: FormData): Promise<void> {
  const read = (key: string) => formText(form, key);
  const id = read("id");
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
      return;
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
      return;
    case "pay":
      await payEditionPurchaseAs(actor, id, read("day"));
      return;
    case "authorize":
      await authorizeEditionBudgetAs(actor, id, read("day"));
      return;
    case "review": {
      const kind = read("kind");
      const decision = read("decision");
      if (
        (kind !== "purchase" && kind !== "budget") ||
        (decision !== "APPROVED" && decision !== "REJECTED")
      )
        throw new DomainError(t("T-260"));
      await decideEditionRequestAs(actor, kind, id, { decision, note: read("note") });
      return;
    }
    default:
      throw new DomainError(t("T-260"));
  }
}

export async function editionFinanceAction(form: FormData) {
  const actor = await requireActorContext(BASE);
  const editionId = formText(form, "edition");
  const path = /^[a-z][a-z0-9]{10,32}$/.test(editionId)
    ? `${BASE}/${editionId}/presupuesto`
    : `${BASE}?revision=1`;
  await attempt(path, () => runOperation(actor, editionId, form), t("T-6052"));
  revalidatePath(BASE, "layout");
  revalidatePath("/admin/mesa");
  redirect(withQuery(path, { guardado: "1" }));
}
