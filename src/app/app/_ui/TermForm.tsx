import type { ReactNode } from "react";
import type { TermRow } from "@/modules/terms";
import { t } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";

type Look = { form: string | undefined; label?: string; select: string; button: string };

/** El semestre que muestra una pantalla: la vuelve a abrir con el elegido. */
export function TermForm({
  terms,
  selected,
  action,
  id = "semestre",
  look,
  children,
}: {
  terms: readonly Pick<TermRow, "id" | "code">[];
  selected: string | undefined;
  action: string;
  id?: string;
  look: Look;
  /** Lo que la pantalla no debe perder al cambiar de semestre. */
  children?: ReactNode;
}) {
  return (
    <ActionForm key={selected} action={action} method="get" className={look.form}>
      {children}
      <label htmlFor={id} className={look.label}>
        {t("T-550")}
      </label>
      <select id={id} name="semestre" defaultValue={selected} className={look.select}>
        {terms.map((item) => (
          <option key={item.id} value={item.id}>
            {item.code}
          </option>
        ))}
      </select>
      <button type="submit" className={look.button}>
        {t("T-250")}
      </button>
    </ActionForm>
  );
}
