import type { ReactNode } from "react";
import { proposalTitle } from "@/modules/finance";
import { tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { formatExactMoney } from "@/shared/lib/money";
import { Button } from "@/shared/ui/Button";
import { Field, TextArea } from "@/shared/ui/Field";
import { revokePurchaseAction } from "../actions";
import { ApprovalPanel } from "./ApprovalPanel";
import { DecidedBy, Decision } from "./Decision";
import type { FinancialApproval } from "./rows";

/** Lo que se pide: la compra, el traslado o el presupuesto con sus rubros. */
function Proposal({ proposal }: { proposal: FinancialApproval["proposal"] }) {
  if (proposal.kind === "PURCHASE") {
    return (
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt>{tList("T-2194")[1]}</dt>
        <dd>{proposal.lineName}</dd>
        <dt>{tList("T-2307")[1]}</dt>
        <dd>{proposal.supplier || "—"}</dd>
        <dt>{tList("T-2194")[0]}</dt>
        <dd>{formatDay(proposal.plannedOn)}</dd>
        {proposal.eventTitle && (
          <>
            <dt>{tList("T-2299")[1]}</dt>
            <dd>{proposal.eventTitle}</dd>
          </>
        )}
      </dl>
    );
  }
  if (proposal.kind === "TRANSFER") {
    return (
      <>
        <p>
          {proposal.eventTitle} · {formatDay(proposal.eventOn)}
        </p>
        <p>{proposal.reason}</p>
      </>
    );
  }
  return (
    <>
      <p>
        {tList("T-2288")[2]} · {formatDay(proposal.submittedOn)}
      </p>
      {proposal.notes && <p>{proposal.notes}</p>}
      <dl>
        {proposal.lines.map((line) => (
          <div key={line.id} className="flex justify-between gap-4">
            <dt>{line.name}</dt>
            <dd>{formatExactMoney(line.assigned)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Anular la compra aprobada que sigue apartando saldo sin pago (ADR-207). */
function RevokePurchaseForm({ approvalId }: { approvalId: string }) {
  const [, , revoke, reason] = tList("T-5212");
  return (
    <form action={revokePurchaseAction} className="flex flex-col gap-3">
      <input name="avalId" type="hidden" value={approvalId} />
      <Field id="aval-anular" label={reason}>
        <TextArea id="aval-anular" name="note" required minLength={2} maxLength={500} rows={3} />
      </Field>
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {revoke}
      </Button>
    </form>
  );
}

export function FinancialDetail({
  approval,
  requestedBy,
  canDecide,
  notice,
}: {
  approval: FinancialApproval;
  requestedBy: string | undefined;
  canDecide: boolean;
  notice: ReactNode;
}) {
  return (
    <ApprovalPanel
      kind={approval.proposal.kind}
      title={proposalTitle(approval.proposal)}
      notice={notice}
    >
      <p>
        {approval.committeeName} · {approval.year}
      </p>
      <p>
        {tList("T-5085")[3]} · {requestedBy ?? "—"} · {formatDateTime(approval.requestedAt)}
      </p>
      <Proposal proposal={approval.proposal} />
      {approval.status === "PENDING" ? (
        <Decision
          kind={approval.proposal.kind}
          id={approval.id}
          canDecide={canDecide}
          seat="VP_FINANCE"
        />
      ) : canDecide ? (
        <RevokePurchaseForm approvalId={approval.id} />
      ) : (
        <DecidedBy seat="VP_FINANCE" />
      )}
    </ApprovalPanel>
  );
}
