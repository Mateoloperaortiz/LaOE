import "server-only";
import { validInput } from "@/app/_lib/action";
import { ruleInputSchema } from "@/modules/permanence";
import { t } from "@/shared/copy";
import { ruleInputFromForm } from "../_ui/rule-form";

/** La regla del formulario; si no pasa, vuelve a `back` diciendo cuáles campos revisar. */
export function validRule(back: string, formData: FormData, committeeScoped: boolean) {
  const parsed = ruleInputSchema.safeParse(ruleInputFromForm(formData, committeeScoped));
  return validInput(back, parsed, (error) =>
    t("T-730", { detalle: error.issues.map((issue) => issue.path.join(".")).join(", ") }),
  );
}
