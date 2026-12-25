import type { ReactNode } from "react";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { ActionForm } from "@/shared/ui/ActionForm";

type Props = {
  action: (formData: FormData) => Promise<void>;
  /** Los ids del registro, que viajan ocultos. */
  hidden: Readonly<Record<string, string>>;
  children: ReactNode;
};

/** El formulario de una action sobre un registro: sus ids ocultos y sus campos. */
export function RecordForm({
  action,
  hidden,
  className,
  children,
}: Props & { className?: string }) {
  return (
    <ActionForm action={action} className={className}>
      <AdminFormBody>
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {children}
      </AdminFormBody>
    </ActionForm>
  );
}

/** Un botón pequeño que solo envía los ids: quitar, subir, marcar. */
export function RecordButton({ action, hidden, children }: Props) {
  return (
    <RecordForm action={action} hidden={hidden}>
      <AdminSubmitButton className="boton-secundario min-h-9 px-3 py-1 text-sm">
        {children}
      </AdminSubmitButton>
    </RecordForm>
  );
}
