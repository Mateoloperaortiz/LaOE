import type { ReactNode } from "react";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";

/** Lo que llevan todos los paneles: de quién es la ficha, a dónde se vuelve y el error de la action. */
export type PanelFrame = { personId: string; closeHref: string; error: string };

/** Un panel lateral de la Persona 360: el aviso, un formulario plano y sus dos botones. */
export function PersonPanel({
  frame,
  title,
  action,
  submit = t("T-253"),
  warm = false,
  disabled = false,
  intro,
  children,
}: {
  frame: PanelFrame;
  title: string;
  action: (formData: FormData) => Promise<void>;
  submit?: string;
  /** Botón cálido, para lo que da de alta o no se deshace. */
  warm?: boolean;
  disabled?: boolean;
  /** Lo que se lee antes del formulario. */
  intro?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <ResourcePanel title={title} closeHref={frame.closeHref} closeLabel={t("T-291")}>
      <ErrorNotice look="box">{frame.error}</ErrorNotice>
      {intro}
      <ActionForm action={action} className="flex flex-col gap-4">
        <AdminFormBody>
          <input type="hidden" name="personId" value={frame.personId} />
          {children}
          <div className="admin-form-actions mt-2 flex flex-wrap items-center gap-3">
            <AdminSubmitButton
              type="submit"
              className={warm ? "boton-calido" : "boton-primario"}
              disabled={disabled}
            >
              {submit}
            </AdminSubmitButton>
            <Link href={frame.closeHref} className="boton-secundario">
              {t("T-254")}
            </Link>
          </div>
        </AdminFormBody>
      </ActionForm>
    </ResourcePanel>
  );
}
