import type { ReactNode } from "react";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { inputClass } from "@/shared/ui/field-class";

/** El panel lateral de una sola acción: sus campos, el botón que la envía y cancelar. */
export function PanelForm({
  title,
  closeHref,
  action,
  submit,
  children,
}: {
  title: string;
  closeHref: string;
  action: (data: FormData) => Promise<void>;
  submit: { label: string; look: "primario" | "calido" };
  children: ReactNode;
}) {
  return (
    <ResourcePanel title={title} closeHref={closeHref} closeLabel={t("T-291")}>
      <ActionForm action={action} className="flex flex-col gap-4">
        <AdminFormBody>
          {children}
          <div className="flex items-center gap-3">
            <AdminSubmitButton
              type="submit"
              className={submit.look === "calido" ? "boton-calido" : "boton-primario"}
            >
              {submit.label}
            </AdminSubmitButton>
            <Link href={closeHref} className="boton-secundario">
              {t("T-254")}
            </Link>
          </div>
        </AdminFormBody>
      </ActionForm>
    </ResourcePanel>
  );
}

/** Un control con su rótulo encima. */
export function LabeledField({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega en `children`
    <label className="flex flex-col gap-1">
      <span className="eyebrow text-xs">{label}</span>
      {children}
    </label>
  );
}

export function ReasonField({
  label,
  help,
  defaultValue,
}: {
  label: string;
  help?: string;
  defaultValue?: string;
}) {
  return (
    <LabeledField label={label}>
      <textarea
        name="reason"
        required
        rows={3}
        defaultValue={defaultValue}
        className={inputClass}
      />
      {help ? <span className="text-xs text-tinta-suave">{help}</span> : null}
    </LabeledField>
  );
}
