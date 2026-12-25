import { z } from "zod";

// Capacidades de un cargo sobre su comité (ADR-058): vocabulario cerrado que el catálogo guarda por
// cargo y que la interfaz agrupa en áreas. La marca decide, no el nombre del cargo.

export const COMMITTEE_CAPABILITIES = [
  "ROSTER",
  "DIRECTION",
  "PERMANENCE",
  "OCCASIONS",
  "EVENTS",
  "BOARD",
  "PROFILE",
  "PARTNERS",
  "FINANCE",
] as const;

export type CommitteeCapability = (typeof COMMITTEE_CAPABILITIES)[number];

export const capabilitySchema = z.enum(COMMITTEE_CAPABILITIES);

/** Áreas de la vista del comité, en el orden de las pestañas (T-2174). */
export const COMMITTEE_AREA_KEYS = [
  "personas",
  "actividades",
  "comunicacion",
  "aliados",
  "finanzas",
] as const;

export type CommitteeArea = (typeof COMMITTEE_AREA_KEYS)[number];

export const AREA_CAPABILITIES: Record<CommitteeArea, readonly CommitteeCapability[]> = {
  personas: ["ROSTER", "DIRECTION", "PERMANENCE"],
  actividades: ["OCCASIONS", "EVENTS"],
  comunicacion: ["BOARD", "PROFILE"],
  aliados: ["PARTNERS"],
  finanzas: ["FINANCE"],
};

/** Filtra lo que no está en el vocabulario y devuelve las capacidades sin repetir, en su orden. */
export function parseCapabilities(values: Iterable<string>): CommitteeCapability[] {
  const wanted = new Set(values);
  return COMMITTEE_CAPABILITIES.filter((capability) => wanted.has(capability));
}

/** Las áreas donde el actor tiene al menos una capacidad, en el orden de las pestañas. */
export function areasFor(granted: Iterable<string>): CommitteeArea[] {
  const held = new Set(granted);
  return COMMITTEE_AREA_KEYS.filter((area) =>
    AREA_CAPABILITIES[area].some((capability) => held.has(capability)),
  );
}
