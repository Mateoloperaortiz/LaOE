import type { InteractionKind, TimelineFilter } from "@/modules/crm";
import type { ActorPermission } from "@/modules/identity";
import { tLabels, tList } from "@/shared/copy";

// Etiquetas compartidas por la cabecera, las pestañas y los paneles de la Persona 360.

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

export function isTab(value: string): value is Tab {
  return (TABS as readonly string[]).includes(value);
}

export function tabLabels(): Record<Tab, string> {
  const names = tLabels("T-432", TABS);
  return Object.fromEntries(TABS.map((tab) => [tab, names[tab] ?? tab])) as Record<Tab, string>;
}

/** El permiso como lo lee GH; el del líder técnico dice de qué comité. */
export function permissionLabel(
  permission: ActorPermission,
  committeeNames: Map<string, string>,
): string {
  const [admin, lider, junta] = tList("T-289");
  switch (permission.code) {
    case "ADMIN":
      return admin;
    case "BOARD":
      return junta;
    case "COMMITTEE_LEADER":
      return `${lider} · ${committeeNames.get(permission.committeeId ?? "") ?? ""}`;
  }
}

export const END_REASONS = [
  "GRADUATION",
  "RESIGNATION",
  "PERMANENCE",
  "EXPULSION",
  "STUDENT_STATUS_LOST",
  "OTHER",
] as const;

/** Filtros de la línea de tiempo en el orden de T-454; "OTHER" agrupa todo lo que no tiene filtro propio. */
export const TIMELINE_FILTERS = [
  "ALL",
  "NOTE",
  "MEMBERSHIP",
  "COMMITTEES",
  "CONSENT",
  "DATA",
  "IMPORTED",
  "OTHER",
  "PARTICIPATION",
  "FORM",
  "PIPELINE",
  "REQUEST",
  "CALL",
] as const satisfies readonly TimelineFilter[];

/** Los tipos con filtro propio; «Otros» es todo lo demás. */
export const MAIN_KINDS: InteractionKind[] = TIMELINE_FILTERS.filter(
  (key) => key !== "ALL" && key !== "OTHER",
);

export type TimelineFilterKey = (typeof TIMELINE_FILTERS)[number];

export function isTimelineFilter(value: string): value is TimelineFilterKey {
  return (TIMELINE_FILTERS as readonly string[]).includes(value);
}
