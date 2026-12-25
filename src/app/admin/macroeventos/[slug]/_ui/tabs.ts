import type { MacroeventGroupKind } from "@/modules/permanence";

/** En el orden de T-2375. */
export const MACROEVENT_TABS = ["mesa", "equipo", "gap", "ediciones"] as const;

export function groupKindOf(tab: (typeof MACROEVENT_TABS)[number]): MacroeventGroupKind {
  return tab === "gap" ? "GAP" : "GT_MACROEVENT";
}
