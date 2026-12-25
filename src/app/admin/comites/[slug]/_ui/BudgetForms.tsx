import { createId } from "@paralleldrive/cuid2";
import type { ReactNode } from "react";
import type { BudgetSummary, EventApprovalListRow } from "@/modules/finance";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { t, tList } from "@/shared/copy";
import { todayKey } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";
import { civilDate } from "../../../personas/_ui/civil-date";
import { namedOptions, type Option, SelectField, TextField } from "../../../personas/_ui/fields";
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
    <ActionForm action={action} className="flex flex-col gap-3">
      <AdminFormBody>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="budgetId" value={budgetId} />
        <h4 className="font-semibold">{title}</h4>
        {children}
      </AdminFormBody>
    </ActionForm>
  );
}

/** Los avales aprobados que cubren un movimiento: los de este presupuesto o de ninguno, en su año. */
function approvalOptions(
  budget: BudgetSummary["budget"],
  approvals: EventApprovalListRow[],
): Option[] {
  return approvals
    .filter(
      (item) =>
        item.status === "APPROVED" &&
        (!item.budgetId || item.budgetId === budget.id) &&
        Number(item.eventOn.slice(0, 4)) === budget.year,
    )
    .map((item) => ({ value: item.id, label: `${item.title} · ${civilDate(item.eventOn)}` }));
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
  const [titulo, mes, notas, registrar] = tList("T-2298");
  return (
    <BudgetForm slug={slug} budgetId={budgetId} title={titulo} action={submitPrerequestAction}>
      <p className="text-xs text-tinta-suave">{months.join(" · ") || "—"}</p>
      <TextField
        id={`presol-${budgetId}-month`}
        label={mes}
        name="month"
        type="month"
        required
        defaultValue={todayKey().slice(0, 7)}
      />
      <TextField id={`presol-${budgetId}-notes`} label={notas} name="notes" />
      <AdminSubmitButton type="submit" className="boton-secundario self-start">
        {registrar}
      </AdminSubmitButton>
    </BudgetForm>
  );
}

export function PurchaseForm({ slug, budget, lines, approvals }: MovementProps) {
  const [fecha, rubro, monto, descripcion] = tList("T-2194");
  const [aval, proveedor, sinAval] = tList("T-2307");
  const prefix = `gasto-${budget.id}`;
  return (
    <BudgetForm slug={slug} budgetId={budget.id} title={t("T-2192")} action={requestPurchaseAction}>
      <input type="hidden" name="requestId" value={createId()} />
      <TextField
        id={`compra-${budget.id}-plannedOn`}
        label={fecha}
        name="plannedOn"
        type="date"
        required
        defaultValue={todayKey()}
      />
      <SelectField
        id={`${prefix}-lineId`}
        label={rubro}
        name="lineId"
        required
        options={namedOptions(lines)}
      />
      <TextField
        id={`${prefix}-amount`}
        label={monto}
        name="amount"
        type="number"
        min="0.01"
        step="0.01"
        required
      />
      <TextField id={`${prefix}-description`} label={descripcion} name="description" required />
      <TextField id={`${prefix}-supplier`} label={proveedor} name="supplier" />
      <SelectField
        id={`${prefix}-approvalId`}
        label={aval}
        name="approvalId"
        blank={sinAval}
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
  const [desde, hacia, monto, motivo] = tList("T-2195");
  const today = todayKey();
  const upcoming = approvals.filter((item) => item.eventOn > today);
  const prefix = `traslado-${budget.id}`;
  return (
    <BudgetForm slug={slug} budgetId={budget.id} title={t("T-2193")} action={requestTransferAction}>
      <SelectField
        id={`${prefix}-fromLineId`}
        label={desde}
        name="fromLineId"
        required
        options={namedOptions(lines)}
      />
      <SelectField
        id={`${prefix}-toLineId`}
        label={hacia}
        name="toLineId"
        required
        options={namedOptions(lines)}
      />
      <TextField
        id={`${prefix}-amount`}
        label={monto}
        name="amount"
        type="number"
        min={1}
        step="0.01"
        required
      />
      <TextField id={`${prefix}-reason`} label={motivo} name="reason" required />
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
