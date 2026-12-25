import { tLabels } from "@/shared/copy";

export const TABS = [
  "resumen",
  "linea",
  "membresia",
  "participacion",
  "permanencia",
  "formularios",
  "comunicaciones",
  "tareas",
  "solicitudes",
  "datos",
] as const;

export type Tab = (typeof TABS)[number];

export function tabLabels(): Record<Tab, string> {
  return tLabels("T-432", TABS);
}
