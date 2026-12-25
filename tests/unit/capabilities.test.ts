import { describe, expect, it } from "vitest";
import {
  areasFor,
  COMMITTEE_AREA_KEYS,
  COMMITTEE_CAPABILITIES,
  capabilitySchema,
  parseCapabilities,
} from "@/modules/people/domain/capabilities";
import { tList } from "@/shared/copy";

// Vocabulario cerrado de capacidades por cargo (ADR-058) y las áreas de la vista del comité.

describe("capacidades por cargo", () => {
  it("tiene una etiqueta por capacidad (T-2179) y un área por pestaña (T-2174)", () => {
    expect(tList("T-2179")).toHaveLength(COMMITTEE_CAPABILITIES.length);
    expect(tList("T-2174")).toHaveLength(COMMITTEE_AREA_KEYS.length);
    for (const capability of COMMITTEE_CAPABILITIES) {
      expect(areasFor([capability])).toHaveLength(1);
    }
  });

  it("filtra lo que no está en el vocabulario y ordena sin repetir", () => {
    expect(parseCapabilities(["FINANCE", "ROSTER", "REY", "ROSTER"])).toEqual([
      "ROSTER",
      "FINANCE",
    ]);
    expect(capabilitySchema.safeParse("REY").success).toBe(false);
  });

  it("resuelve las áreas del actor por sus capacidades", () => {
    expect(areasFor(["ROSTER", "PERMANENCE"])).toEqual(["personas"]);
    expect(areasFor(["OCCASIONS"])).toEqual(["actividades"]);
    expect(areasFor(["FINANCE", "PARTNERS", "BOARD"])).toEqual([
      "comunicacion",
      "aliados",
      "finanzas",
    ]);
    expect(areasFor([])).toEqual([]);
  });
});
