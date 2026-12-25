import type { ReactNode } from "react";
import type { GhReviewRubric } from "@/modules/people";
import { tList } from "@/shared/copy";
import { formatDateTime, formatDay } from "@/shared/lib/dates";
import { Fact, FactList } from "../../_kit/facts";
import { GhReview } from "../gh/GhReview";
import { ApprovalPanel } from "./ApprovalPanel";
import { Decision } from "./Decision";
import type { CandidacyApproval, SanctionApproval } from "./rows";

// Lo que decide la VP de Gestión Humana: postulaciones y faltas, con su rúbrica al lado.

export function CandidacyDetail({
  approval,
  rubric,
  canDecide,
  notice,
}: {
  approval: CandidacyApproval;
  rubric: GhReviewRubric | null;
  canDecide: boolean;
  notice: ReactNode;
}) {
  return (
    <ApprovalPanel kind="CANDIDACY" title={approval.personName} notice={notice}>
      <p>
        {approval.committeeName} · {approval.roleLabel}
      </p>
      <p>
        {tList("T-5085")[5]} · {formatDateTime(approval.requestedAt)}
      </p>
      {rubric && (
        <GhReview
          key={approval.id}
          rubric={rubric}
          fields={{
            kind: "CANDIDACY",
            role: !!approval.roleCode,
            term: !!approval.termId,
            committee: !!approval.committeeId,
          }}
        />
      )}
      <Decision kind="CANDIDACY" id={approval.id} canDecide={canDecide} seat="VP_GH" />
    </ApprovalPanel>
  );
}

export function SanctionDetail({
  approval,
  rubric,
  canDecide,
  notice,
}: {
  approval: SanctionApproval;
  rubric: GhReviewRubric | null;
  canDecide: boolean;
  notice: ReactNode;
}) {
  const [person, kind, cause, reference, occurredOn, issuedBy] = tList("T-5096");
  return (
    <ApprovalPanel kind="SANCTION" title={approval.personName} notice={notice}>
      <FactList>
        <Fact label={person}>{approval.personName}</Fact>
        <Fact label={kind}>{approval.kindLabel}</Fact>
        <Fact label={tList("T-5085")[0]}>{approval.committeeName ?? "—"}</Fact>
        <Fact label={occurredOn}>{formatDay(approval.occurredOn)}</Fact>
        <Fact label={issuedBy}>{approval.issuedByName ?? "—"}</Fact>
        {approval.reference ? <Fact label={reference}>{approval.reference}</Fact> : null}
      </FactList>
      <p className="text-sm">
        <span className="text-tinta-secundaria">{cause}: </span>
        {approval.cause}
      </p>
      {rubric && (
        <GhReview
          key={approval.id}
          rubric={rubric}
          fields={{
            kind: "SANCTION",
            cause: !!approval.cause.trim(),
            reference: !!approval.reference?.trim(),
            occurredOn: !!approval.occurredOn,
            committee: !!approval.committeeId,
          }}
        />
      )}
      <Decision kind="SANCTION" id={approval.id} canDecide={canDecide} seat="VP_GH" />
    </ApprovalPanel>
  );
}
