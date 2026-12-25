import type { ReactNode } from "react";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { RecordForm } from "./RecordForm";

export type PanelFormProps = {
  title: string;
  closeHref: string;
  action: (formData: FormData) => Promise<void>;
  hidden?: Readonly<Record<string, string>>;
  submit?: string;
  /** Botón cálido, para lo que da de alta o no se deshace. */
  warm?: boolean;
  disabled?: boolean;
  /** Los botones quedan pegados abajo mientras se recorre un formulario largo. */
  stickyButtons?: boolean;
  /** Lo que se lee antes del formulario. */
  intro?: ReactNode;
  children?: ReactNode;
};

/** El panel lateral de una sola acción: sus campos, el botón que la envía y cancelar. */
export function PanelForm({
  title,
  closeHref,
  action,
  hidden = {},
  submit = t("T-253"),
  warm = false,
  disabled = false,
  stickyButtons = false,
  intro,
  children,
}: PanelFormProps) {
  return (
    <ResourcePanel title={title} closeHref={closeHref} closeLabel={t("T-291")}>
      {intro}
      <RecordForm action={action} hidden={hidden} className="flex flex-col gap-4">
        {children}
        <div
          className={
            stickyButtons
              ? "admin-form-actions mt-2 flex flex-wrap items-center gap-3"
              : "flex items-center gap-3"
          }
        >
          <AdminSubmitButton
            type="submit"
            className={warm ? "boton-calido" : "boton-primario"}
            disabled={disabled}
          >
            {submit}
          </AdminSubmitButton>
          <Link href={closeHref} className="boton-secundario">
            {t("T-254")}
          </Link>
        </div>
      </RecordForm>
    </ResourcePanel>
  );
}
