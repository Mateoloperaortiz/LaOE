import type { ReactNode } from "react";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";

type Action = (formData: FormData) => Promise<void>;
type Fields = Record<string, string>;

export function HiddenFields({ fields }: { fields: Fields }) {
  return Object.entries(fields).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}

/** Un botón que envía datos fijos. */
export function ActionButton({
  action,
  fields,
  className = "boton-secundario min-h-9 px-3 py-1 text-sm",
  children,
}: {
  action: Action;
  fields: Fields;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ActionForm action={action}>
      <AdminFormBody>
        <HiddenFields fields={fields} />
        <AdminSubmitButton type="submit" className={className}>
          {children}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

/** Un formulario en el panel lateral, con guardar y cancelar. */
export function FormPanel({
  title,
  action,
  fields,
  closeHref,
  save,
  disabled,
  children,
}: {
  title: string;
  action: Action;
  fields: Fields;
  closeHref: string;
  save: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <ResourcePanel title={title} closeHref={closeHref} closeLabel={t("T-291")}>
      <ActionForm action={action} className="flex flex-col gap-4">
        <AdminFormBody>
          <HiddenFields fields={fields} />
          {children}
          <div className="flex items-center gap-3">
            <AdminSubmitButton type="submit" className="boton-calido" disabled={disabled}>
              {save}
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

/** La etiqueta pequeña encima de su control. */
export function LabeledControl({
  id,
  label,
  children,
}: {
  id: string;
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="eyebrow text-xs">
        {label}
      </label>
      {children}
    </div>
  );
}
