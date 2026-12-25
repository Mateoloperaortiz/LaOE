import type { ReactNode } from "react";
import { t, tList } from "@/shared/copy";
import { ReasonField } from "../../_kit/fields";
import { PanelForm } from "../../_kit/PanelForm";
import { annulAction } from "../revision/actions";

/** Panel que pide el motivo de una acción; los avisos van como hijos. */
export function ReasonPanel({
  title,
  label = t("T-2526"),
  submit = title,
  action,
  hidden,
  back,
  children,
}: {
  title: string;
  label?: string;
  submit?: string;
  action: (formData: FormData) => Promise<void>;
  hidden: Readonly<Record<string, string>>;
  back: string;
  children?: ReactNode;
}) {
  return (
    <PanelForm
      title={title}
      closeHref={back}
      action={action}
      hidden={{ ...hidden, back }}
      submit={submit}
      warm
    >
      {children}
      <ReasonField label={label} />
    </PanelForm>
  );
}

export function AnnulPanel({ participationId, back }: { participationId: string; back: string }) {
  const [title, warning] = tList("T-2530");
  return (
    <ReasonPanel title={title} action={annulAction} hidden={{ participationId }} back={back}>
      <p className="text-sm">{warning}</p>
    </ReasonPanel>
  );
}
