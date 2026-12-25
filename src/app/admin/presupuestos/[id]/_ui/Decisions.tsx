import { FinancialApprovals } from "@/app/admin/_kit/FinancialApprovals";
import { SelectField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import { Section } from "@/app/admin/_kit/Section";
import { APPROVERS, type BudgetSummary, LATE_BUDGET_SANCTION_PERCENT } from "@/modules/finance";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { optionsOf } from "@/shared/admin-kit/options";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDay, todayKey } from "@/shared/lib/dates";
import {
  approveAction,
  closeAction,
  openAction,
  requestBudgetDraftApprovalAction,
  sanctionAction,
} from "../actions";

type Budget = BudgetSummary["budget"];

// La única aprobación que anota ADMIN: la de la VP Financiera se pide como aval (ADR-208).
const APPROVER = "STUDENT_DEVELOPMENT";

function ApprovalForm({ budgetId }: { budgetId: string }) {
  const recordApprovalLabel = tList("T-2303")[0];
  const [approverLabel, dateLabel] = tList("T-2312");
  return (
    <RecordForm
      action={approveAction}
      hidden={{ budgetId }}
      className="flex flex-wrap items-end gap-3"
    >
      <SelectField
        id="aprobacion-approver"
        label={approverLabel}
        name="approver"
        required
        options={optionsOf([APPROVER], tLabels("T-2304", APPROVERS))}
      />
      <TextField
        id="aprobacion-on"
        label={dateLabel}
        name="on"
        type="date"
        required
        defaultValue={todayKey()}
      />
      <AdminSubmitButton className="boton-secundario">{recordApprovalLabel}</AdminSubmitButton>
    </RecordForm>
  );
}

function StatusForm({ budget }: { budget: Budget }) {
  const draft = budget.status === "DRAFT";
  const [, openLabel, closeLabel] = tList("T-2303");
  return (
    <RecordForm action={draft ? openAction : closeAction} hidden={{ budgetId: budget.id }}>
      <AdminSubmitButton className={draft ? "boton-primario" : "boton-secundario"}>
        {draft ? openLabel : closeLabel}
      </AdminSubmitButton>
    </RecordForm>
  );
}

export function Approvals({ summary: { budget, financialApprovals } }: { summary: BudgetSummary }) {
  const fieldLabels = tList("T-2288");
  const approvedOn = (key: string | null) => (key ? formatDay(key) : "—");
  return (
    <Section id="aprobaciones" title={tList("T-2302")[0]}>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2305")}</p>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-5217")}</p>
      <p className="text-sm">
        {fieldLabels[3]}: {approvedOn(budget.studentDevelopmentApprovedOn)} · {fieldLabels[4]}:{" "}
        {approvedOn(budget.vpFinanceApprovedOn)}
      </p>
      <FinancialApprovals
        budget={budget}
        history={financialApprovals}
        action={requestBudgetDraftApprovalAction}
      />
      {budget.status === "CLOSED" ? null : (
        <div className="flex flex-wrap items-end gap-4">
          <ApprovalForm budgetId={budget.id} />
          <StatusForm budget={budget} />
        </div>
      )}
    </Section>
  );
}

export function Sanction({ budget }: { budget: Budget }) {
  const applySanctionLabel = tList("T-2303")[3];
  const [, , percentLabel, reasonLabel] = tList("T-2312");
  const fieldLabels = tList("T-2288");
  return (
    <Section id="sancion" title={tList("T-2302")[1]}>
      <p className="max-w-prose text-sm text-tinta-suave">{t("T-2306")}</p>
      <p className="text-sm">
        {fieldLabels[5]}: {budget.sanctionPercent} %
        {budget.sanctionReason ? ` · ${fieldLabels[6]}: ${budget.sanctionReason}` : ""}
      </p>
      {budget.status === "CLOSED" ? null : (
        <RecordForm
          action={sanctionAction}
          hidden={{ budgetId: budget.id }}
          className="flex flex-wrap items-end gap-3"
        >
          <TextField
            id="sancion-percent"
            label={percentLabel}
            name="percent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            defaultValue={String(budget.sanctionPercent || LATE_BUDGET_SANCTION_PERCENT)}
          />
          <TextField id="sancion-reason" label={reasonLabel} name="reason" required />
          <AdminSubmitButton className="boton-secundario">{applySanctionLabel}</AdminSubmitButton>
        </RecordForm>
      )}
    </Section>
  );
}
