import type { ReactNode } from "react";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";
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
    <ResourcePanel title={title} closeHref={back} closeLabel={t("T-291")}>
      <ActionForm action={action} className="flex flex-col gap-4">
        <AdminFormBody>
          {children}
          <label className="flex flex-col gap-1">
            <span className="eyebrow text-xs">{label}</span>
            <textarea name="reason" required rows={3} className={inputClass} />
          </label>
          <div className="flex items-center gap-3">
            <AdminSubmitButton type="submit" className="boton-calido">
              {submit}
            </AdminSubmitButton>
            <Link href={back} className="boton-secundario">
              {t("T-254")}
            </Link>
          </div>
        </AdminFormBody>
      </ActionForm>
    </ResourcePanel>
  );
}

export function AnnulPanel({ participationId, back }: { participationId: string; back: string }) {
  const [title, warning] = tList("T-2530");
  return (
    <ReasonPanel title={title} action={annulAction} back={back}>
      <input type="hidden" name="participationId" value={participationId} />
      <input type="hidden" name="back" value={back} />
      <p className="text-sm">{warning}</p>
    </ReasonPanel>
  );
}
