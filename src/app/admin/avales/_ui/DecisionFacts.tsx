import type { EventApprovalDetail } from "@/modules/finance";
import { tList } from "@/shared/copy";
import { RiskBadge } from "../../_kit/event-approval";
import { Fact } from "../../_kit/facts";

/** El motivo de la decisión y el semáforo con su porqué, en la ficha y en la hoja impresa. */
export function DecisionFacts({ approval }: { approval: EventApprovalDetail }) {
  const [risk, why] = tList("T-5103");
  return (
    <>
      {approval.decisionNote ? (
        <Fact label={tList("T-5085")[6]}>{approval.decisionNote}</Fact>
      ) : null}
      <Fact label={risk}>
        <RiskBadge level={approval.riskLevel} />
      </Fact>
      {approval.riskJustification ? <Fact label={why}>{approval.riskJustification}</Fact> : null}
    </>
  );
}
