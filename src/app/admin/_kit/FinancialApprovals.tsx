import type { BudgetSummary } from "@/modules/finance";
import { BUDGET_APPROVAL_CANCELLATIONS, proposalTitle } from "@/modules/finance";
import { APPOINTMENT_KINDS, boardApprovalLabel } from "@/modules/people";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { tLabels, tList } from "@/shared/copy";
import { formatDate, todayKey } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";

type Row = BudgetSummary["financialApprovals"][number];

/**
 * El comité retira la compra pendiente o desiste de la aprobada sin pago, con motivo (ADR-207). Solo
 * se pinta en Finanzas del comité, que es quien pasa la acción.
 */
function CancelForm({
  row,
  slug,
  budgetId,
  action,
  label,
}: {
  row: Row;
  slug: string;
  budgetId: string;
  action: (data: FormData) => Promise<void>;
  label: string;
}) {
  const motivo = tList("T-5212")[3];
  return (
    <ActionForm action={action}>
      <AdminFormBody>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="budgetId" value={budgetId} />
        <input type="hidden" name="purchaseId" value={row.id} />
        <Campo id={`anular-${row.id}`} label={motivo ?? ""}>
          <input
            id={`anular-${row.id}`}
            className={inputClass}
            name="note"
            required
            minLength={2}
            maxLength={500}
          />
        </Campo>
        <AdminSubmitButton type="submit" className="boton-secundario self-start">
          {label}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}

export function FinancialApprovals({
  budget,
  history,
  action,
  paymentAction,
  withdrawAction,
  desistAction,
  slug,
}: {
  budget: BudgetSummary["budget"];
  history: BudgetSummary["financialApprovals"];
  action: (data: FormData) => Promise<void>;
  paymentAction?: (data: FormData) => Promise<void>;
  withdrawAction?: (data: FormData) => Promise<void>;
  desistAction?: (data: FormData) => Promise<void>;
  slug?: string;
}) {
  const [heading, ask] = tList("T-5159");
  const [register, dateLabel, awaitingPayment, paid] = tList("T-5165");
  const [withdraw, desist] = tList("T-5212");
  const seats = tLabels("T-444", APPOINTMENT_KINDS);
  const cancellations = tLabels("T-5211", BUDGET_APPROVAL_CANCELLATIONS);
  // El aval de la VP para el borrador, ordinario (ADR-208) o extraordinario (ADR-199 regla 2).
  const canRequest =
    budget.status === "DRAFT" &&
    !budget.vpFinanceApprovedOn &&
    !history.some(
      (r) =>
        (r.proposal.kind === "EXTRAORDINARY" || r.proposal.kind === "ORDINARY") &&
        r.status === "PENDING",
    );
  if (!canRequest && !history.length) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={heading}>
      <h4 className="font-semibold">{heading}</h4>
      {history.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {history.map((row) => (
            <li key={row.id}>
              {proposalTitle(row.proposal)} · {formatDate(row.requestedAt)} ·{" "}
              {boardApprovalLabel(row.status)}
              {row.cancellation && ` · ${cancellations[row.cancellation]}`}
              {row.decidedAt && (
                <p>
                  {row.decidedByName ?? "—"} ·{" "}
                  {row.decidedAs === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_FINANCE} ·{" "}
                  {formatDate(row.decidedAt)}
                </p>
              )}
              {row.decisionNote && <p>{row.decisionNote}</p>}
              {row.cancellation && row.cancelledAt && (
                <p>
                  {cancellations[row.cancellation]} · {row.cancelledByName ?? "—"}
                  {row.cancelledAs &&
                    ` · ${row.cancelledAs === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_FINANCE}`}{" "}
                  · {formatDate(row.cancelledAt)} · {row.cancellationNote}
                </p>
              )}
              {row.proposal.kind === "PURCHASE" &&
                row.status === "PENDING" &&
                !row.cancellation &&
                withdrawAction &&
                slug && (
                  <CancelForm
                    row={row}
                    slug={slug}
                    budgetId={budget.id}
                    action={withdrawAction}
                    label={withdraw}
                  />
                )}
              {row.proposal.kind === "PURCHASE" &&
                row.status === "APPROVED" &&
                !row.cancellation && (
                  <>
                    {" · "}
                    {row.expenseId ? paid : awaitingPayment}
                    {paymentAction && slug && budget.status === "OPEN" && !row.expenseId && (
                      <ActionForm action={paymentAction}>
                        <AdminFormBody>
                          <input type="hidden" name="slug" value={slug} />
                          <input type="hidden" name="budgetId" value={budget.id} />
                          <input type="hidden" name="purchaseId" value={row.id} />
                          <Campo id={`pago-${row.id}`} label={dateLabel ?? ""}>
                            <input
                              id={`pago-${row.id}`}
                              className={inputClass}
                              name="paidOn"
                              type="date"
                              required
                              min={row.decidedAt ? todayKey(row.decidedAt) : undefined}
                              max={todayKey()}
                              defaultValue={todayKey()}
                            />
                          </Campo>
                          <AdminSubmitButton type="submit" className="boton-secundario self-start">
                            {register}
                          </AdminSubmitButton>
                        </AdminFormBody>
                      </ActionForm>
                    )}
                    {desistAction && slug && !row.expenseId && (
                      <CancelForm
                        row={row}
                        slug={slug}
                        budgetId={budget.id}
                        action={desistAction}
                        label={desist}
                      />
                    )}
                  </>
                )}
            </li>
          ))}
        </ul>
      )}
      {canRequest && (
        <ActionForm action={action}>
          <AdminFormBody>
            <input type="hidden" name="budgetId" value={budget.id} />
            <input type="hidden" name="committeeId" value={budget.committeeId} />
            {slug && <input type="hidden" name="slug" value={slug} />}
            <AdminSubmitButton type="submit" className="boton-secundario">
              {ask}
            </AdminSubmitButton>
          </AdminFormBody>
        </ActionForm>
      )}
    </section>
  );
}
