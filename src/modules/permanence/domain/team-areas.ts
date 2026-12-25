import { tLabels } from "@/shared/copy";

const COMMON = [
  "GENERAL",
  "PUBLICIDAD",
  "LOGISTICA",
  "FINANZAS",
  "RELACIONES_PUBLICAS",
  "MERCADEO",
  "GESTION_HUMANA",
] as const;
export const TEAM_AREA_CODES = [
  ...COMMON,
  "AGENDA_ACADEMICA",
  "SEGURIDAD",
  "CARNIVAL",
  "THE_GAMES",
] as const;

/** Las áreas que solo tiene el equipo de ese macroevento, además de las comunes. */
const EXTRA_AREAS: Readonly<Record<string, readonly (typeof TEAM_AREA_CODES)[number][]>> = {
  enfemenino: ["AGENDA_ACADEMICA"],
  "dias-eafit": ["SEGURIDAD", "CARNIVAL", "THE_GAMES"],
};

/** Áreas de trabajo independientes de los cargos de dirección (ADR-065). */
export function macroeventAreas(slug: string) {
  return [...COMMON, ...(EXTRA_AREAS[slug] ?? [])].map((code) => ({
    code,
    label: teamAreaLabel(code),
  }));
}

export function teamAreaLabel(code: string): string {
  const labels: Readonly<Record<string, string>> = tLabels("T-2376", TEAM_AREA_CODES);
  return labels[code] ?? code;
}
