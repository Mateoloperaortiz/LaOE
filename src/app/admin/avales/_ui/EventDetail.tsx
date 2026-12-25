import type { ReactNode } from "react";
import { EventApprovalHistory, RedRiskNotice } from "@/app/_ui/event-approval";
import {
  type EventApprovalDetail,
  eventApprovalStatusLabel,
  RISK_LEVELS,
  riskLevelLabel,
} from "@/modules/finance";
import { t, tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea } from "@/shared/ui/Field";
import { Fact, FactList } from "../../_kit/facts";
import { changeEventApprovalRiskAction, returnEventApprovalAction } from "../actions";
import { StatusBadge } from "./ApprovalList";
import { ApprovalPanel } from "./ApprovalPanel";
import { Decision } from "./Decision";
import { DecisionFacts } from "./DecisionFacts";

function ReturnForm({ approvalId }: { approvalId: string }) {
  const [send, comments] = tList("T-5106");
  return (
    <form action={returnEventApprovalAction} className="admin-approval-form">
      <h3>{t("T-5502")}</h3>
      <input name="avalId" type="hidden" value={approvalId} />
      <Field id="aval-comentarios" label={comments}>
        <TextArea id="aval-comentarios" name="note" maxLength={1000} rows={2} required />
      </Field>
      <Button type="submit" variant="secondary" area="operation" className="self-start">
        {send}
      </Button>
    </form>
  );
}

function RiskForm({ approval }: { approval: EventApprovalDetail }) {
  const [title, level, reason, change] = tList("T-5107");
  return (
    <form action={changeEventApprovalRiskAction} className="admin-approval-form">
      <h3 className="text-sm font-semibold">{title}</h3>
      <input name="avalId" type="hidden" value={approval.id} />
      <Field id="aval-nivel" label={level}>
        <Select id="aval-nivel" name="riskLevel" defaultValue={approval.riskLevel ?? ""} required>
          <option value="" disabled>
            —
          </option>
          {RISK_LEVELS.map((option) => (
            <option key={option} value={option}>
              {riskLevelLabel(option)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="aval-motivo-semaforo" label={reason}>
        <TextArea id="aval-motivo-semaforo" name="note" maxLength={500} rows={2} />
      </Field>
      <Button type="submit" variant="secondary" area="operation" className="self-start">
        {change}
      </Button>
    </form>
  );
}

/** El aval de un evento: la Presidencia lo decide, lo devuelve y le cambia el semáforo (ADR-197). */
export function EventDetail({
  approval,
  protocol,
  names,
  canDecide,
  notice,
}: {
  approval: EventApprovalDetail;
  protocol: { id: string } | null;
  names: Map<string, string>;
  canDecide: boolean;
  notice: ReactNode;
}) {
  const [committee, , eventOn, requestedBy, status, requestedAt] = tList("T-5085");
  const [print, , version] = tList("T-5114");
  return (
    <ApprovalPanel kind="EVENT" title={approval.title} notice={notice}>
      <FactList>
        <Fact label={committee}>{approval.committeeName}</Fact>
        <Fact label={eventOn}>{formatDay(approval.eventOn)}</Fact>
        <Fact label={requestedBy}>{names.get(approval.requestedById ?? "") ?? "—"}</Fact>
        <Fact label={requestedAt}>{formatDateTime(approval.requestedAt)}</Fact>
        <Fact label={status}>
          <StatusBadge status={approval.status} label={eventApprovalStatusLabel(approval.status)} />
        </Fact>
        <DecisionFacts approval={approval} />
      </FactList>
      {approval.riskLevel === "RED" ? <RedRiskNotice protocol={protocol} /> : null}
      {approval.description ? <p className="text-sm">{approval.description}</p> : null}
      <p className="text-sm">
        <span className="text-tinta-secundaria">
          {version.replace("{versión}", String(approval.version))} ·{" "}
        </span>
        <Link href={`/admin/avales/${approval.id}/imprimir`}>{print}</Link>
      </p>
      {approval.status === "PENDING" ? (
        <Decision kind="EVENT" id={approval.id} canDecide={canDecide} seat="PRESIDENT" />
      ) : null}
      {canDecide && approval.status === "PENDING" ? <ReturnForm approvalId={approval.id} /> : null}
      {canDecide && approval.status !== "REJECTED" ? <RiskForm approval={approval} /> : null}
      <EventApprovalHistory entries={approval.entries} names={names} headingId="aval-historia" />
    </ApprovalPanel>
  );
}
