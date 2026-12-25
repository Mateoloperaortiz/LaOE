import { BudgetLinesTable } from "@/app/admin/_kit/BudgetLinesTable";
import { Section } from "@/app/admin/_kit/Section";
import type { BudgetSummary } from "@/modules/finance";
import { inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { setLinesAction } from "../actions";

const BLANK_LINES = 3;

function LinesForm({ budgetId, lines }: { budgetId: string; lines: BudgetSummary["rawLines"] }) {
  const [nombre, asignadoCampo, orden] = tList("T-2203");
  const guardarRubros = tList("T-2303")[4];
  const rows = [...lines, ...Array.from({ length: BLANK_LINES }, () => null)];
  return (
    <ActionForm action={setLinesAction} className="flex flex-col gap-3">
      <AdminFormBody>
        <input type="hidden" name="budgetId" value={budgetId} />
        <div className="grid gap-2">
          {rows.map((line, index) => (
            <div key={line?.id ?? `nueva-${index}`} className="grid gap-2 sm:grid-cols-3">
              <input type="hidden" name={`line-${index}-id`} value={line?.id ?? ""} />
              <label className="flex flex-col gap-1 text-xs" htmlFor={`line-${index}-name`}>
                {nombre}
                <input
                  id={`line-${index}-name`}
                  name={`line-${index}-name`}
                  defaultValue={line?.name ?? ""}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs" htmlFor={`line-${index}-assigned`}>
                {asignadoCampo}
                <input
                  id={`line-${index}-assigned`}
                  name={`line-${index}-assigned`}
                  type="number"
                  min={0}
                  step="0.01"
                  defaultValue={line ? String(line.assigned) : ""}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs" htmlFor={`line-${index}-sortOrder`}>
                {orden}
                <input
                  id={`line-${index}-sortOrder`}
                  name={`line-${index}-sortOrder`}
                  type="number"
                  min={0}
                  defaultValue={line ? String(line.sortOrder) : String(index)}
                  className={inputClass}
                />
              </label>
            </div>
          ))}
        </div>
        <AdminSubmitButton type="submit" className="boton-secundario self-start">
          {guardarRubros}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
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
