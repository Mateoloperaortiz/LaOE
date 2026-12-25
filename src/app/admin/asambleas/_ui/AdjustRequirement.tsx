import { t, tList } from "@/shared/copy";
import { inputClass } from "@/shared/ui/field-class";
import { ErrorNotice } from "@/shared/ui/Notice";
import { LabeledField, PanelForm, ReasonField } from "../../_kit/PanelForm";
import { adjustRequirementAction } from "../actions";
import type { AssemblyRequirement } from "./Compliance";

function Check({ name, label, checked }: { name: string; label: string; checked: boolean }) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <input
        name={name}
        type="checkbox"
        defaultChecked={checked}
        className="size-5 accent-oe-navy"
      />
      <span>{label}</span>
    </label>
  );
}

/** El ajuste individual del requisito, siempre con motivo. */
export function AdjustRequirement({
  target,
  termId,
  base,
  error,
}: {
  target: AssemblyRequirement;
  termId: string;
  base: string;
  error: string;
}) {
  const [title, ordinary, election, runoff, reason] = tList("T-640");
  const { requirement } = target;
  return (
    <PanelForm
      title={title}
      closeHref={base}
      action={adjustRequirementAction}
      submit={{ label: t("T-253"), look: "primario" }}
    >
      <input type="hidden" name="termId" value={termId} />
      <input type="hidden" name="personId" value={target.personId} />
      <p className="font-semibold">{target.name}</p>
      <ErrorNotice>{error}</ErrorNotice>
      <LabeledField label={ordinary}>
        <input
          name="requiredOrdinary"
          type="number"
          min={0}
          max={10}
          defaultValue={requirement.requiredOrdinary}
          required
          className={inputClass}
        />
      </LabeledField>
      <Check
        name="requiresBoardElection"
        label={election}
        checked={requirement.requiresBoardElection}
      />
      <Check name="requiresRunoff" label={runoff} checked={requirement.requiresRunoff} />
      <ReasonField label={reason} defaultValue={requirement.reason ?? ""} />
    </PanelForm>
  );
}
