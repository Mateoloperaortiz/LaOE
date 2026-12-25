import type { ReactNode } from "react";
import { t, tList } from "@/shared/copy";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { ReasonField } from "../../_kit/fields";
import { PanelForm } from "../../_kit/PanelForm";
import { annulAction } from "../revision/actions";

/** Panel que pide el motivo de una acción; los campos ocultos y los avisos van como hijos. */
export function ReasonPanel({
  title,
  label = t("T-2526"),
  submit = title,
  action,
  back,
  children,
}: {
  title: string;
  label?: string;
  submit?: string;
  action: (formData: FormData) => Promise<void>;
  back: string;
  children: ReactNode;
}) {
  return (
    <PanelForm title={title} closeHref={back} action={action} submit={submit} warm>
      {children}
      <ReasonField label={label} />
    </PanelForm>
  );
}

export function AnnulPanel({ participationId, back }: { participationId: string; back: string }) {
  const [title, warning] = tList("T-2530");
  return (
    <ReasonPanel title={title} action={annulAction} back={back}>
      <HiddenFields values={{ participationId, back }} />
      <p className="text-sm">{warning}</p>
    </ReasonPanel>
  );
}
