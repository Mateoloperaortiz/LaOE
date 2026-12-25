import "server-only";
import { validInput } from "@/app/_lib/action";
import { ruleInputSchema, type TableRef } from "@/modules/permanence";
import { t } from "@/shared/copy";
import { ruleInputFromForm } from "./rule-form";

/** La regla del formulario; si no pasa, vuelve a `back` diciendo cuáles campos revisar. */
export function validRule(back: string, formData: FormData, scope: TableRef["scope"]) {
  const parsed = ruleInputSchema.safeParse(ruleInputFromForm(formData, scope));
  return validInput(back, parsed, (error) =>
    t("T-730", { detalle: error.issues.map((issue) => issue.path.join(".")).join(", ") }),
  );
}
