import type { ReactNode } from "react";
import {
  approvalStatusLabel,
  type EventApprovalDetail,
  RISK_LEVELS,
  riskLevelLabel,
} from "@/modules/finance";
import { t, tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { Button } from "@/shared/ui/Button";
import { Field, Select, TextArea } from "@/shared/ui/Field";
import { AvalHistoria, RiesgoBadge, RiesgoRojo } from "../../_kit/aval";
import { Fact, FactList } from "../../_kit/facts";
import { changeRiskAction, returnAvalAction } from "../actions";
import { StatusBadge } from "./AvalList";
import { AvalPanel } from "./AvalPanel";
import { Decision } from "./Decision";

function ReturnForm({ avalId }: { avalId: string }) {
  const [send, comments] = tList("T-5106");
  return (
    <form action={returnAvalAction} className="admin-approval-form">
      <h3>{t("T-5502")}</h3>
      <input name="avalId" type="hidden" value={avalId} />
      <Field id="aval-comentarios" label={comments}>
        <TextArea id="aval-comentarios" name="note" maxLength={1000} rows={2} required />
      </Field>
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {send}
      </Button>
    </form>
  );
}

function RiskForm({ aval }: { aval: EventApprovalDetail }) {
  const [title, level, reason, change] = tList("T-5107");
  return (
    <form action={changeRiskAction} className="admin-approval-form">
      <h3 className="text-sm font-semibold">{title}</h3>
      <input name="avalId" type="hidden" value={aval.id} />
      <Field id="aval-nivel" label={level}>
        <Select id="aval-nivel" name="riskLevel" defaultValue={aval.riskLevel ?? ""} required>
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
      <Button type="submit" variant="secundaria" area="operacion" className="self-start">
        {change}
      </Button>
    </form>
  );
}

/** El aval de un evento: la Presidencia lo decide, lo devuelve y le cambia el semáforo (ADR-197). */
export function EventDetail({
  aval,
  protocol,
  names,
  canDecide,
  notice,
}: {
  aval: EventApprovalDetail;
  protocol: { id: string } | null;
  names: Map<string, string>;
  canDecide: boolean;
  notice: ReactNode;
}) {
  const [committee, , eventOn, requestedBy, status, requestedAt, reason] = tList("T-5085");
  const [risk, why] = tList("T-5103");
  const [print, , version] = tList("T-5114");
  return (
    <AvalPanel kind="EVENT" title={aval.title} notice={notice}>
      <FactList>
        <Fact label={committee}>{aval.committeeName}</Fact>
        <Fact label={eventOn}>{formatDay(aval.eventOn)}</Fact>
        <Fact label={requestedBy}>{names.get(aval.requestedById ?? "") ?? "—"}</Fact>
        <Fact label={requestedAt}>{formatDateTime(aval.requestedAt)}</Fact>
        <Fact label={status}>
          <StatusBadge status={aval.status} label={approvalStatusLabel(aval.status)} />
        </Fact>
        {aval.decisionNote ? <Fact label={reason}>{aval.decisionNote}</Fact> : null}
        <Fact label={risk}>
          <RiesgoBadge level={aval.riskLevel} />
        </Fact>
        {aval.riskJustification ? <Fact label={why}>{aval.riskJustification}</Fact> : null}
      </FactList>
      {aval.riskLevel === "RED" ? <RiesgoRojo protocol={protocol} /> : null}
      {aval.description ? <p className="text-sm">{aval.description}</p> : null}
      <p className="text-sm">
        <span className="text-tinta-secundaria">
          {version.replace("{versión}", String(aval.version))} ·{" "}
        </span>
        <Link href={`/admin/avales/${aval.id}/imprimir`}>{print}</Link>
      </p>
      {aval.status === "PENDING" ? (
        <Decision kind="EVENT" id={aval.id} canDecide={canDecide} seat="PRESIDENT" />
      ) : null}
      {canDecide && aval.status === "PENDING" ? <ReturnForm avalId={aval.id} /> : null}
      {canDecide && aval.status !== "REJECTED" ? <RiskForm aval={aval} /> : null}
      <AvalHistoria entries={aval.entries} names={names} headingId="aval-historia" />
    </AvalPanel>
  );
}
