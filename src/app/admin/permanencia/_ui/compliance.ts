import { tLabels } from "@/shared/copy";

const CONDITIONS = ["ACTIVE", "NEW", "PROBATION", "TRANSFER"] as const;

export function conditionLabel(condition: string): string {
  const labels: Readonly<Record<string, string>> = tLabels("T-792", CONDITIONS);
  return labels[condition] ?? "";
}

/** El color de la insignia de un estado de cumplimiento. */
export function complianceTone(state: string): "naranja" | "amarillo" | "sky" {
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
