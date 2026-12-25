import type { MacroeventGroupKind } from "@/modules/permanence";

/** Las pestañas de la vista, en el orden de T-2375. */
export const MACROEVENT_TABS = ["mesa", "equipo", "gap", "ediciones"] as const;

/** El grupo con el que trabaja cada pestaña: la del GAP con el suyo y las demás con el GT. */
export function groupKindOf(tab: (typeof MACROEVENT_TABS)[number]): MacroeventGroupKind {
  return tab === "gap" ? "GAP" : "GT_MACROEVENT";
}
