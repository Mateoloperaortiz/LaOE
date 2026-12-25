import type { ComponentProps } from "react";
import { BudgetLinesTable } from "@/app/admin/_kit/BudgetLinesTable";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { Section } from "@/app/admin/_kit/Section";
import type { BudgetSummary } from "@/modules/finance";
import { adminFieldClass } from "@/shared/admin-kit/AdminFields";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { setLinesAction } from "../actions";

const BLANK_LINES = 3;

/** Una casilla de la tabla de rubros; su nombre en el formulario es el mismo `id`. */
function LineField({
  id,
  label,
  ...input
}: { id: string; label: string } & Omit<ComponentProps<"input">, "className">) {
  return (
    <label className="flex flex-col gap-1 text-xs" htmlFor={id}>
      {label}
      <input id={id} name={id} {...input} className={adminFieldClass} />
    </label>
  );
}

function LinesForm({ budgetId, lines }: { budgetId: string; lines: BudgetSummary["rawLines"] }) {
  const [nameLabel, assignedLabel, orderLabel] = tList("T-2203");
  const saveLabel = tList("T-2303")[4];
  const rows = [...lines, ...Array.from({ length: BLANK_LINES }, () => null)];
  return (
    <RecordForm action={setLinesAction} hidden={{ budgetId }} className="flex flex-col gap-3">
      <div className="grid gap-2">
        {rows.map((line, index) => (
          <div key={line?.id ?? `nueva-${index}`} className="grid gap-2 sm:grid-cols-3">
            <input type="hidden" name={`line-${index}-id`} value={line?.id ?? ""} />
            <LineField
              id={`line-${index}-name`}
              label={nameLabel}
              defaultValue={line?.name ?? ""}
            />
            <LineField
              id={`line-${index}-assigned`}
              label={assignedLabel}
              type="number"
              min={0}
              step="0.01"
              defaultValue={line ? String(line.assigned) : ""}
            />
            <LineField
              id={`line-${index}-sortOrder`}
              label={orderLabel}
              type="number"
              min={0}
              defaultValue={String(line ? line.sortOrder : index)}
            />
          </div>
        ))}
      </div>
      <AdminSubmitButton className="boton-secundario self-start">{saveLabel}</AdminSubmitButton>
    </RecordForm>
  );
}

export function Lines({ summary: { budget, lines, rawLines } }: { summary: BudgetSummary }) {
  const title = tList("T-2190")[1];
  return (
    <Section id="rubros" title={title}>
      <BudgetLinesTable label={title} lines={lines} />
      {budget.status === "OPEN" ? (
        <p className="max-w-prose text-sm text-tinta-suave">{t("T-5164")}</p>
      ) : null}
      {budget.status === "CLOSED" ? null : <LinesForm budgetId={budget.id} lines={rawLines} />}
    </Section>
  );
}
