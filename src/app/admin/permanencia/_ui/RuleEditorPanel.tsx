import type { Rule } from "@/modules/permanence";
import { RuleForm } from "@/modules/permanence/components/RuleForm";
import { ResourcePanel } from "@/shared/admin-kit";
import { t, tList } from "@/shared/copy";
import { ruleFormLabels, ruleFormValues } from "./rule-form";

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
      <RuleForm
        action={action}
        values={ruleFormValues(rule)}
        hidden={{ ...hidden, id: rule?.id ?? "" }}
        committeeScoped={committeeScoped}
        labels={ruleFormLabels()}
        cancelHref={closeHref}
        error={error || null}
      />
    </ResourcePanel>
  );
}
