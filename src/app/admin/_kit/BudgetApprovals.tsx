import {
  BUDGET_APPROVAL_CANCELLATIONS,
  type BudgetSummary,
  isBudgetDraftProposal,
  proposalTitle,
} from "@/modules/finance";
import { boardApprovalLabel, boardSeatLabel } from "@/modules/people";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { tLabels, tList } from "@/shared/copy";
import { formatDate, todayKey } from "@/shared/lib/dates";
import { TextField } from "./fields";
import { RecordButton, RecordForm } from "./RecordForm";

type Row = BudgetSummary["budgetApprovals"][number];
type Action = (data: FormData) => Promise<void>;
type FormProps = { row: Row; slug: string; budgetId: string; action: Action };

/** Lo que el comité hace con sus compras desde Finanzas; en la revisión de la VP no viaja. */
type CommitteeActions = { slug: string; pay: Action; withdraw: Action; cancel: Action };

/** El comité retira la compra pendiente o desiste de la aprobada sin pago, con motivo (ADR-207). */
function CancelForm({ row, slug, budgetId, action, label }: FormProps & { label: string }) {
  const reasonLabel = tList("T-5212")[3];
  return (
    <RecordForm action={action} hidden={{ slug, budgetId, purchaseId: row.id }}>
      <TextField
        id={`anular-${row.id}`}
        label={reasonLabel}
        name="note"
        required
        minLength={2}
        maxLength={500}
      />
      <AdminSubmitButton className="boton-secundario self-start">{label}</AdminSubmitButton>
    </RecordForm>
  );
}

function PaymentForm({ row, slug, budgetId, action }: FormProps) {
  const [register, dateLabel] = tList("T-5165");
  return (
    <RecordForm action={action} hidden={{ slug, budgetId, purchaseId: row.id }}>
      <TextField
        id={`pago-${row.id}`}
        label={dateLabel}
        name="paidOn"
        type="date"
        required
        min={row.decidedAt ? todayKey(row.decidedAt) : undefined}
        max={todayKey()}
        defaultValue={todayKey()}
      />
      <AdminSubmitButton className="boton-secundario self-start">{register}</AdminSubmitButton>
    </RecordForm>
  );
}

/** En qué va una compra y lo que el comité puede hacer con ella. */
function PurchaseSteps({
  row,
  budget,
  committee,
}: {
  row: Row;
  budget: BudgetSummary["budget"];
  committee: CommitteeActions | undefined;
}) {
  const [, , awaitingPayment, paid] = tList("T-5165");
  const [withdraw, cancel] = tList("T-5212");
  const actions = row.expenseId ? undefined : committee;
  const purchase = { row, budgetId: budget.id };
  if (row.status === "PENDING") {
    return actions ? (
      <CancelForm {...purchase} slug={actions.slug} action={actions.withdraw} label={withdraw} />
    ) : null;
  }
  if (row.status !== "APPROVED") return null;
  return (
    <>
      {" · "}
      {row.expenseId ? paid : awaitingPayment}
      {actions && budget.status === "OPEN" ? (
        <PaymentForm {...purchase} slug={actions.slug} action={actions.pay} />
      ) : null}
      {actions ? (
        <CancelForm {...purchase} slug={actions.slug} action={actions.cancel} label={cancel} />
      ) : null}
    </>
  );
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
          {row.decidedByName ?? "—"} · {boardSeatLabel("VP_FINANCE", row.decidedAs)} ·{" "}
          {formatDate(row.decidedAt)}
        </p>
      )}
      {row.decisionNote && <p>{row.decisionNote}</p>}
      {row.cancellation && row.cancelledAt && (
        <p>
          {cancellations[row.cancellation]} · {row.cancelledByName ?? "—"}
          {row.cancelledAs && ` · ${boardSeatLabel("VP_FINANCE", row.cancelledAs)}`} ·{" "}
          {formatDate(row.cancelledAt)} · {row.cancellationNote}
        </p>
      )}
    </>
  );
}

export function BudgetApprovals({
  budget,
  history,
  action,
  committee,
}: {
  budget: BudgetSummary["budget"];
  history: BudgetSummary["budgetApprovals"];
  action: Action;
  committee?: CommitteeActions;
}) {
  const [heading, ask] = tList("T-5159");
  // El aval de la VP para el borrador, ordinario (ADR-208) o extraordinario (ADR-199).
  const canRequest =
    budget.status === "DRAFT" &&
    !budget.vpFinanceApprovedOn &&
    !history.some((r) => r.status === "PENDING" && isBudgetDraftProposal(r.proposal));
  if (!canRequest && !history.length) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={heading}>
      <h4 className="font-semibold">{heading}</h4>
      {history.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {history.map((row) => (
            <li key={row.id}>
              <ApprovalHistory row={row} />
              {row.proposal.kind === "PURCHASE" && !row.cancellation ? (
                <PurchaseSteps row={row} budget={budget} committee={committee} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canRequest && (
        <RecordButton
          action={action}
          hidden={{
            budgetId: budget.id,
            committeeId: budget.committeeId,
            ...(committee ? { slug: committee.slug } : {}),
          }}
          className="boton-secundario"
        >
          {ask}
        </RecordButton>
      )}
    </section>
  );
}
