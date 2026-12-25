import { tLabels } from "@/shared/copy";
import { WORK_GROUP_KINDS, type WorkGroupKind } from "./params";
import {
  COMPLIANCE_STATES,
  CONDITIONS,
  type Condition,
  DECISION_KINDS,
  type DecisionKind,
  EVALUATIONS,
  type Evaluation,
  type PermanenceState,
} from "./permanence-types";

export function groupKindLabel(kind: WorkGroupKind): string {
  return tLabels("T-725", WORK_GROUP_KINDS)[kind] ?? kind;
}

export function evaluationLabel(evaluation: Evaluation): string {
  return tLabels("T-750", EVALUATIONS)[evaluation] ?? evaluation;
}

export function complianceLabel(state: PermanenceState): string {
  return tLabels("T-791", COMPLIANCE_STATES)[state] ?? state;
}

export function conditionLabel(condition: Condition): string {
  return tLabels("T-792", CONDITIONS)[condition] ?? condition;
}

export function decisionLabel(decision: DecisionKind): string {
  return tLabels("T-802", DECISION_KINDS)[decision] ?? decision;
}
