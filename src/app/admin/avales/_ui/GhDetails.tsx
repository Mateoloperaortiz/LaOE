import type { ReactNode } from "react";
import type { GhReviewRubric } from "@/modules/people";
import { tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { Fact, FactList } from "../../_kit/facts";
import { GhReview } from "../gh/GhReview";
import { AvalPanel } from "./AvalPanel";
import { Decision } from "./Decision";
import type { CandidacyAval, SanctionAval } from "./rows";

// Lo que decide la VP de Gestión Humana: postulaciones y faltas, con su rúbrica al lado.

export function CandidacyDetail({
  aval,
  rubric,
  canDecide,
  notice,
}: {
  aval: CandidacyAval;
  rubric: GhReviewRubric | null;
  canDecide: boolean;
  notice: ReactNode;
}) {
  return (
    <AvalPanel kind="CANDIDACY" title={aval.personName} notice={notice}>
      <p>
        {aval.committeeName} · {aval.roleLabel}
      </p>
      <p>
        {tList("T-5085")[5]} · {formatDateTime(aval.requestedAt)}
      </p>
      {rubric && (
        <GhReview
          key={aval.id}
          rubric={rubric}
          fields={{
            kind: "CANDIDACY",
            role: !!aval.roleCode,
            term: !!aval.termId,
            committee: !!aval.committeeId,
          }}
        />
      )}
      <Decision kind="CANDIDACY" id={aval.id} canDecide={canDecide} seat="VP_GH" />
    </AvalPanel>
  );
}

export function SanctionDetail({
  aval,
  rubric,
  canDecide,
  notice,
}: {
  aval: SanctionAval;
  rubric: GhReviewRubric | null;
  canDecide: boolean;
  notice: ReactNode;
}) {
  const [person, kind, cause, reference, occurredOn, issuedBy] = tList("T-5096");
  return (
    <AvalPanel kind="SANCTION" title={aval.personName} notice={notice}>
      <FactList>
        <Fact label={person}>{aval.personName}</Fact>
        <Fact label={kind}>{aval.kindLabel}</Fact>
        <Fact label={tList("T-5085")[0]}>{aval.committeeName ?? "—"}</Fact>
        <Fact label={occurredOn}>{formatDay(aval.occurredOn)}</Fact>
        <Fact label={issuedBy}>{aval.issuedByName ?? "—"}</Fact>
        {aval.reference ? <Fact label={reference}>{aval.reference}</Fact> : null}
      </FactList>
      <p className="text-sm">
        <span className="text-tinta-secundaria">{cause}: </span>
        {aval.cause}
      </p>
      {rubric && (
        <GhReview
          key={aval.id}
          rubric={rubric}
          fields={{
            kind: "SANCTION",
            cause: !!aval.cause.trim(),
            reference: !!aval.reference?.trim(),
            occurredOn: !!aval.occurredOn,
            committee: !!aval.committeeId,
          }}
        />
      )}
      <Decision kind="SANCTION" id={aval.id} canDecide={canDecide} seat="VP_GH" />
    </AvalPanel>
  );
}
