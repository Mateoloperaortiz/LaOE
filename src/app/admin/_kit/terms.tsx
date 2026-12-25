import type { ReactNode } from "react";
import { type SearchParams, single } from "@/app/_lib/search";
import { getCurrentTerm, listAllTerms, type TermRow } from "@/modules/terms";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";

/** El semestre que pide la URL; si no es válido, el actual y, a falta de actual, el primero. */
export async function resolveTerm(
  requested: SearchParams[string],
): Promise<{ terms: TermRow[]; term: TermRow | undefined }> {
  const [terms, current] = await Promise.all([listAllTerms(), getCurrentTerm()]);
  const id = single(requested);
  return { terms, term: terms.find((item) => item.id === id) ?? current ?? terms[0] };
}

export function TermFilter({
  action,
  label = tList("T-570")[0],
  name = "termId",
  term,
  terms,
  className = "",
  children,
}: {
  action: string;
  label?: string;
  /** El parámetro de la URL, que también es el id del selector. */
  name?: string;
  term: Pick<TermRow, "id">;
  terms: ReadonlyArray<Pick<TermRow, "id" | "code">>;
  className?: string;
  /** Campos ocultos que el filtro conserva al recargar. */
  children?: ReactNode;
}) {
  return (
    <ActionForm
      key={term.id}
      action={action}
      method="get"
      className={`flex items-center gap-2 text-sm ${className}`.trim()}
    >
      {children}
      <label htmlFor={name} className="eyebrow text-xs">
        {label}
      </label>
      <select
        id={name}
        name={name}
        defaultValue={term.id}
        className="rounded-xl border-2 border-borde bg-fondo px-3 py-1"
      >
        {terms.map((item) => (
          <option key={item.id} value={item.id}>
            {item.code}
          </option>
        ))}
      </select>
      <AdminSubmitButton type="submit" className="boton-secundario min-h-8 px-3 py-1 text-sm">
        {t("T-250")}
      </AdminSubmitButton>
    </ActionForm>
  );
}

export function NoTerms({ title, message = t("T-650") }: { title: string; message?: string }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-display-lg">{title}</h1>
      <p className="text-tinta-suave">{message}</p>
    </div>
  );
}
