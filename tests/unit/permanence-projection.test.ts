import { describe, expect, it } from "vitest";
import type { CriterionResult, Notice } from "@/modules/permanence";
import { hasProjection, visibleNotices } from "@/modules/permanence/components/projection";

const criterion: CriterionResult = {
  ruleId: "regla",
  key: "criterio",
  label: "Criterio",
  computation: "MANUAL",
  weight: 20,
  achieved: 0,
  remaining: 20,
  detail: { type: "MANUAL", credited: null, reason: null },
};
const general = [criterion];
const results = [
  { committeeId: "a", criteria: [criterion] },
  { committeeId: "b", criteria: [] },
];
const notices: Notice[] = [
  { kind: "MID_TERM", committeeId: "a", values: {} },
  { kind: "NO_ALCANZA", committeeId: "b", values: {} },
  { kind: "CLOSING_WARNING", committeeId: "b", values: {} },
  { kind: "MANDATORY_ASSEMBLY", occasionId: "asamblea", values: {} },
  { kind: "EVALUATIONS_PENDING", values: {} },
];

describe("presentación de permanencia con tablas incompletas", () => {
  it("solo proyecta con las dos tablas durante el semestre", () => {
    expect(hasProjection({ general }, { criteria: [criterion] }, false)).toBe(true);
    expect(hasProjection({ general: [] }, { criteria: [criterion] }, false)).toBe(false);
    expect(hasProjection({ general }, { criteria: [] }, false)).toBe(false);
    expect(hasProjection({ general: [] }, { criteria: [] }, false)).toBe(false);
  });
  it("distingue comités y conserva avisos independientes de los puntajes", () => {
    expect(visibleNotices({ live: true, notices, result: { general, results } })).toEqual([
      notices[0],
      notices[3],
      notices[4],
    ]);
    expect(visibleNotices({ live: true, notices, result: { general: [], results } })).toEqual([
      notices[3],
      notices[4],
    ]);
  });
  it("siempre conserva el cierre congelado", () => {
    expect(hasProjection({ general: [] }, { criteria: [] }, true)).toBe(true);
    expect(visibleNotices({ live: false, notices, result: { general: [], results } })).toEqual(
      notices,
    );
  });
});
