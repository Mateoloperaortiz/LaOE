import type { EventApprovalDetail } from "@/modules/finance";
import { tList } from "@/shared/copy";
import { RiesgoBadge } from "../../_kit/aval";
import { Fact } from "../../_kit/facts";

/** El motivo de la decisión y el semáforo con su porqué, en la ficha y en la hoja impresa. */
export function DecisionFacts({ aval }: { aval: EventApprovalDetail }) {
  const [risk, why] = tList("T-5103");
  return (
    <>
      {aval.decisionNote ? <Fact label={tList("T-5085")[6]}>{aval.decisionNote}</Fact> : null}
      <Fact label={risk}>
        <RiesgoBadge level={aval.riskLevel} />
      </Fact>
      {aval.riskJustification ? <Fact label={why}>{aval.riskJustification}</Fact> : null}
    </>
  );
}
