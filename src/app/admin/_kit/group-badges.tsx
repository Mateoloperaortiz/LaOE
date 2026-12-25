import {
  type Evaluation,
  evaluationLabel,
  groupKindLabel,
  type WorkGroupKind,
} from "@/modules/permanence";
import { Insignia } from "@/shared/brand";
import { t } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";

export function GroupKindBadge({ kind }: { kind: WorkGroupKind }) {
  return <Insignia background="sky">{groupKindLabel(kind)}</Insignia>;
}

const EVALUATION_TONES = { PENDING: "paper", GOOD: "amarillo", INSUFFICIENT: "naranja" } as const;

export function EvaluationBadge({ evaluation }: { evaluation: Evaluation }) {
  return (
    <Insignia background={EVALUATION_TONES[evaluation]}>{evaluationLabel(evaluation)}</Insignia>
  );
}

export function evaluatedBy(evaluator: string, at: Date): string {
  return t("T-770", { evaluador: evaluator, fecha: formatDateTime(at) });
}
