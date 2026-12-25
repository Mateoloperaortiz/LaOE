import { createId } from "@paralleldrive/cuid2";
import type { ReactNode } from "react";
import { SelectField, TextField } from "@/app/admin/_kit/fields";
import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { BudgetSummary, EventApprovalListRow } from "@/modules/finance";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { namedOptions } from "@/shared/admin-kit/options";
import type { FilterOption } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { formatDay, todayKey } from "@/shared/lib/dates";
import { requestPurchaseAction, requestTransferAction, submitPrerequestAction } from "../actions";

// Lo que el comité pide sobre un presupuesto abierto: la presolicitud del mes, una compra y un traslado.

type MovementProps = {
  slug: string;
  budget: BudgetSummary["budget"];
  lines: BudgetSummary["rawLines"];
  approvals: EventApprovalListRow[];
};

function BudgetForm({
  slug,
  budgetId,
  title,
  action,
  children,
}: {
  slug: string;
  budgetId: string;
  title: string;
  action: (formData: FormData) => Promise<void>;
  children: ReactNode;
}) {
  return (
    <RecordForm action={action} hidden={{ slug, budgetId }} className="flex flex-col gap-3">
      <h4 className="font-semibold">{title}</h4>
      {children}
    </RecordForm>
  );
}

/** Los avales aprobados que cubren un movimiento: los de este presupuesto o de ninguno, en su año. */
function approvalOptions(
  budget: BudgetSummary["budget"],
  approvals: EventApprovalListRow[],
): FilterOption[] {
  return approvals
    .filter(
      (item) =>
        item.status === "APPROVED" &&
        (!item.budgetId || item.budgetId === budget.id) &&
        Number(item.eventOn.slice(0, 4)) === budget.year,
    )
    .map((item) => ({ value: item.id, label: `${item.title} · ${formatDay(item.eventOn)}` }));
}

export function PrerequestForm({
  slug,
  budgetId,
  months,
}: {
  slug: string;
  budgetId: string;
  months: string[];
}) {
  const [title, month, notes, submit] = tList("T-2298");
  return (
    <BudgetForm slug={slug} budgetId={budgetId} title={title} action={submitPrerequestAction}>
      <p className="text-xs text-tinta-suave">{months.join(" · ") || "—"}</p>
      <TextField
        id={`presol-${budgetId}-month`}
        label={month}
        name="month"
        type="month"
        required
        defaultValue={todayKey().slice(0, 7)}
      />
      <TextField id={`presol-${budgetId}-notes`} label={notes} name="notes" />
      <AdminSubmitButton type="submit" className="boton-secundario self-start">
        {submit}
      </AdminSubmitButton>
    </BudgetForm>
  );
}

export function PurchaseForm({ slug, budget, lines, approvals }: MovementProps) {
  const [date, line, amount, description] = tList("T-2194");
  const [approval, supplier, noApproval] = tList("T-2307");
  const prefix = `gasto-${budget.id}`;
  return (
    <BudgetForm slug={slug} budgetId={budget.id} title={t("T-2192")} action={requestPurchaseAction}>
      <input type="hidden" name="requestId" value={createId()} />
      <TextField
        id={`compra-${budget.id}-plannedOn`}
        label={date}
        name="plannedOn"
        type="date"
        required
        defaultValue={todayKey()}
      />
      <SelectField
        id={`${prefix}-lineId`}
        label={line}
        name="lineId"
        required
        options={namedOptions(lines)}
      />
      <TextField
        id={`${prefix}-amount`}
        label={amount}
        name="amount"
        type="number"
        min="0.01"
        step="0.01"
        required
      />
      <TextField id={`${prefix}-description`} label={description} name="description" required />
      <TextField id={`${prefix}-supplier`} label={supplier} name="supplier" />
      <SelectField
        id={`${prefix}-approvalId`}
        label={approval}
        name="approvalId"
        blank={noApproval}
        options={approvalOptions(budget, approvals)}
      />
      <AdminSubmitButton type="submit" className="boton-primario self-start">
        {t("T-2192")}
      </AdminSubmitButton>
    </BudgetForm>
  );
}

/** El traslado exige el aval de un evento que todavía no pasó. */
export function TransferForm({ slug, budget, lines, approvals }: MovementProps) {
  const [fromLine, toLine, amount, reason] = tList("T-2195");
  const today = todayKey();
  const upcoming = approvals.filter((item) => item.eventOn > today);
  const prefix = `traslado-${budget.id}`;
  return (
    <BudgetForm slug={slug} budgetId={budget.id} title={t("T-2193")} action={requestTransferAction}>
      <SelectField
        id={`${prefix}-fromLineId`}
        label={fromLine}
        name="fromLineId"
        required
        options={namedOptions(lines)}
      />
      <SelectField
        id={`${prefix}-toLineId`}
        label={toLine}
        name="toLineId"
        required
        options={namedOptions(lines)}
      />
      <TextField
        id={`${prefix}-amount`}
        label={amount}
        name="amount"
        type="number"
        min={1}
        step="0.01"
        required
      />
      <TextField id={`${prefix}-reason`} label={reason} name="reason" required />
      <SelectField
        id={`${prefix}-approvalId`}
        label={t("T-2334")}
        name="approvalId"
        required
        blank={tList("T-2307")[2]}
        options={approvalOptions(budget, upcoming)}
      />
      <AdminSubmitButton type="submit" className="boton-secundario self-start">
        {t("T-2193")}
      </AdminSubmitButton>
    </BudgetForm>
  );
}
