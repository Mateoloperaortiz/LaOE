import {
  BUDGET_APPROVAL_CANCELLATIONS,
  type BudgetSummary,
  proposalTitle,
} from "@/modules/finance";
import { APPOINTMENT_KINDS, boardApprovalLabel } from "@/modules/people";
import { Campo, inputClass } from "@/shared/admin-kit/AdminFields";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { tLabels, tList } from "@/shared/copy";
import { formatDate, todayKey } from "@/shared/lib/dates";
import { ActionForm } from "@/shared/ui/ActionForm";

type Row = BudgetSummary["financialApprovals"][number];
type Action = (data: FormData) => Promise<void>;
type FormProps = { row: Row; slug: string; budgetId: string; action: Action };

/** Lo que el comité hace con sus compras desde Finanzas; en la revisión de la VP no viaja. */
type PurchaseActions = Partial<Record<"pay" | "withdraw" | "desist", Action | undefined>>;

/** El comité retira la compra pendiente o desiste de la aprobada sin pago, con motivo (ADR-207). */
function CancelForm({ row, slug, budgetId, action, label }: FormProps & { label: string }) {
  const motivo = tList("T-5212")[3];
  return (
    <ActionForm action={action}>
      <AdminFormBody>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="budgetId" value={budgetId} />
        <input type="hidden" name="purchaseId" value={row.id} />
        <Campo id={`anular-${row.id}`} label={motivo}>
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

function PaymentForm({ row, slug, budgetId, action }: FormProps) {
  const [register, dateLabel] = tList("T-5165");
  return (
    <ActionForm action={action}>
      <AdminFormBody>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="budgetId" value={budgetId} />
        <input type="hidden" name="purchaseId" value={row.id} />
        <Campo id={`pago-${row.id}`} label={dateLabel}>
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
  );
}

/** En qué va una compra y lo que el comité puede hacer con ella. */
function PurchaseSteps({
  row,
  budget,
  slug,
  actions,
}: {
  row: Row;
  budget: BudgetSummary["budget"];
  slug: string | undefined;
  actions: PurchaseActions;
}) {
  const [, , awaitingPayment, paid] = tList("T-5165");
  const [withdraw, desist] = tList("T-5212");
  const form = slug && !row.expenseId ? { row, slug, budgetId: budget.id } : null;
  if (row.status === "PENDING") {
    return form && actions.withdraw ? (
      <CancelForm {...form} action={actions.withdraw} label={withdraw} />
    ) : null;
  }
  if (row.status !== "APPROVED") return null;
  return (
    <>
      {" · "}
      {row.expenseId ? paid : awaitingPayment}
      {form && actions.pay && budget.status === "OPEN" ? (
        <PaymentForm {...form} action={actions.pay} />
      ) : null}
      {form && actions.desist ? (
        <CancelForm {...form} action={actions.desist} label={desist} />
      ) : null}
    </>
  );
}

function seatLabel(as: string | null): string {
  const seats = tLabels("T-444", APPOINTMENT_KINDS);
  return as === "PRESIDENCY" ? seats.PRESIDENT : seats.VP_FINANCE;
}

/** Quién decidió, por qué y, si se anuló, quién la anuló. */
function ApprovalHistory({ row }: { row: Row }) {
  const cancellations = tLabels("T-5211", BUDGET_APPROVAL_CANCELLATIONS);
  return (
    <>
      {proposalTitle(row.proposal)} · {formatDate(row.requestedAt)} ·{" "}
      {boardApprovalLabel(row.status)}
      {row.cancellation && ` · ${cancellations[row.cancellation]}`}
      {row.decidedAt && (
        <p>
          {row.decidedByName ?? "—"} · {seatLabel(row.decidedAs)} · {formatDate(row.decidedAt)}
        </p>
      )}
      {row.decisionNote && <p>{row.decisionNote}</p>}
      {row.cancellation && row.cancelledAt && (
        <p>
          {cancellations[row.cancellation]} · {row.cancelledByName ?? "—"}
          {row.cancelledAs && ` · ${seatLabel(row.cancelledAs)}`} · {formatDate(row.cancelledAt)} ·{" "}
          {row.cancellationNote}
        </p>
      )}
    </>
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
  action: Action;
  paymentAction?: Action;
  withdrawAction?: Action;
  desistAction?: Action;
  slug?: string;
}) {
  const [heading, ask] = tList("T-5159");
  // El aval de la VP para el borrador, ordinario (ADR-208) o extraordinario (ADR-199).
  const canRequest =
    budget.status === "DRAFT" &&
    !budget.vpFinanceApprovedOn &&
    !history.some(
      (r) =>
        (r.proposal.kind === "EXTRAORDINARY" || r.proposal.kind === "ORDINARY") &&
        r.status === "PENDING",
    );
  if (!canRequest && !history.length) return null;
  const purchaseActions = {
    pay: paymentAction,
    withdraw: withdrawAction,
    desist: desistAction,
  };
  return (
    <section className="flex flex-col gap-2" aria-label={heading}>
      <h4 className="font-semibold">{heading}</h4>
      {history.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {history.map((row) => (
            <li key={row.id}>
              <ApprovalHistory row={row} />
              {row.proposal.kind === "PURCHASE" && !row.cancellation ? (
                <PurchaseSteps row={row} budget={budget} slug={slug} actions={purchaseActions} />
              ) : null}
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
