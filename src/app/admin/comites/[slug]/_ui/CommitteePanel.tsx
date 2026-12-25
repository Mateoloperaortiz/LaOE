import type { ReactNode } from "react";
import type { CommitteeArea } from "@/modules/people";
import { ResourcePanel } from "@/shared/admin-kit";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { ErrorNotice } from "@/shared/ui/Notice";
import { areaHref } from "./href";

/** De qué comité y área es un panel, y el error con el que volvió la action. */
export type PanelFrame = { slug: string; area: CommitteeArea; error: string };

/** Un panel lateral de la vista del comité: el aviso, un formulario plano y sus dos botones. */
export function CommitteePanel({
  frame: { slug, area, error },
  title,
  action,
  submit = t("T-253"),
  personId,
  children,
}: {
  frame: PanelFrame;
  title: string;
  action: (formData: FormData) => Promise<void>;
  submit?: string;
  /** El miembro sobre el que actúa, si es uno. */
  personId?: string;
  children: ReactNode;
}) {
  const closeHref = areaHref(slug, area);
  return (
    <ResourcePanel title={title} closeHref={closeHref} closeLabel={t("T-291")}>
      <ActionForm action={action} className="flex flex-col gap-4">
        <AdminFormBody>
          <input type="hidden" name="slug" value={slug} />
          {personId ? <input type="hidden" name="personId" value={personId} /> : null}
          <ErrorNotice>{error}</ErrorNotice>
          {children}
          <div className="flex items-center gap-3">
            <AdminSubmitButton type="submit" className="boton-primario">
              {submit}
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

/** Un control sin `id`: la etiqueta lo envuelve. */
export function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega en `children` y queda dentro de la etiqueta
    <label className="flex flex-col gap-1">
      <span className="eyebrow text-xs">{label}</span>
      {children}
    </label>
  );
}
