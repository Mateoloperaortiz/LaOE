import { WORK_GROUP_KINDS } from "@/modules/permanence";
import { Insignia } from "@/shared/brand";
import { t, tLabels } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";

const EVALUATIONS = ["PENDING", "GOOD", "INSUFFICIENT"] as const;

export function GroupKindBadge({ kind }: { kind: string }) {
  const labels: Readonly<Record<string, string>> = tLabels("T-725", WORK_GROUP_KINDS);
  return <Insignia fondo="sky">{labels[kind] ?? ""}</Insignia>;
}

const EVALUATION_TONES = { PENDING: "paper", GOOD: "amarillo", INSUFFICIENT: "naranja" } as const;

export function EvaluationBadge({ evaluation }: { evaluation: (typeof EVALUATIONS)[number] }) {
  const labels = tLabels("T-750", EVALUATIONS);
  return <Insignia fondo={EVALUATION_TONES[evaluation]}>{labels[evaluation] ?? ""}</Insignia>;
}

/** Quién evaluó y cuándo. */
export function evaluatedBy(evaluator: string, at: Date): string {
  return t("T-770", { evaluador: evaluator, fecha: formatDateTime(at) });
}
