import type { ReactNode } from "react";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { ActionForm } from "@/shared/ui/ActionForm";
import { HiddenFields } from "@/shared/ui/HiddenFields";

type Props = {
  action: (formData: FormData) => Promise<void>;
  hidden?: Readonly<Record<string, string>> | undefined;
  className?: string | undefined;
  children: ReactNode;
};

/** El formulario de una action sobre un registro: sus ids ocultos y sus campos. */
export function RecordForm({ action, hidden = {}, className, children }: Props) {
  return (
    <ActionForm action={action} className={className}>
      <AdminFormBody>
        <HiddenFields values={hidden} />
        {children}
      </AdminFormBody>
    </ActionForm>
  );
}

/** Un botón que solo envía los ids: quitar, subir, marcar. */
export function RecordButton({
  action,
  hidden,
  className = "boton-secundario min-h-9 px-3 py-1 text-sm",
  children,
}: Props) {
  return (
    <RecordForm action={action} hidden={hidden}>
      <AdminSubmitButton className={className}>{children}</AdminSubmitButton>
    </RecordForm>
  );
}
