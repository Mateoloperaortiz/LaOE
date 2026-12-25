import type { CommitteeResult } from "@/modules/permanence";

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
