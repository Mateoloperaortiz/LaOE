import type { Rule } from "@/modules/permanence";
import { ReglaForm } from "@/modules/permanence/components/ReglaForm";
import { ResourcePanel } from "@/shared/admin-kit";
import { t, tList } from "@/shared/copy";
import { reglaFormLabels, reglaFormValues } from "./reglas";

/** El editor de un criterio, o el de uno nuevo si no llega `rule`; lo usan GH y el comité. */
export function RuleEditorPanel({
  rule,
  action,
  hidden,
  committeeScoped,
  closeHref,
  error,
}: {
  rule: Rule | null;
  action: (formData: FormData) => Promise<void>;
  hidden: Record<string, string>;
  committeeScoped: boolean;
  closeHref: string;
  error: string;
}) {
  return (
    <ResourcePanel
      title={rule ? rule.label : tList("T-715")[0]}
      closeHref={closeHref}
      closeLabel={t("T-291")}
    >
      <ReglaForm
        action={action}
        values={reglaFormValues(rule)}
        hidden={{ ...hidden, id: rule?.id ?? "" }}
        committeeScoped={committeeScoped}
        labels={reglaFormLabels()}
        cancelHref={closeHref}
        error={error || null}
      />
    </ResourcePanel>
  );
}
