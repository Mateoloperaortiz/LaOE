import type { CommitteeResult } from "@/modules/permanence";
import { tLabels } from "@/shared/copy";

const CONDITIONS = ["ACTIVE", "NEW", "PROBATION", "TRANSFER"] as const;

export function conditionLabel(condition: (typeof CONDITIONS)[number]): string {
  return tLabels("T-792", CONDITIONS)[condition] ?? "";
}

/** El color de la insignia de un estado de cumplimiento. */
export function complianceTone(state: CommitteeResult["state"]): "naranja" | "amarillo" | "sky" {
  switch (state) {
    case "NO_ALCANZA":
    case "NO_CUMPLE":
      return "naranja";
    case "EN_RIESGO":
    case "PRUEBA":
      return "amarillo";
    default:
      return "sky";
  }
}
