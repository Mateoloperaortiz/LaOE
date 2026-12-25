import { describe, expect, it } from "vitest";
import { optionsOf } from "@/shared/admin-kit/options";

describe("las opciones de un selector", () => {
  it("lleva cada valor con su etiqueta, en el orden de la lista", () => {
    expect(optionsOf(["B", "A"], { A: "Primera", B: "Segunda" })).toEqual([
      { value: "B", label: "Segunda" },
      { value: "A", label: "Primera" },
    ]);
  });

  it("un valor sin etiqueta se ve con su código (decisión abierta 75)", () => {
    const labels = { A: "Primera" } as Record<"A" | "NUEVO", string>;
    expect(optionsOf(["NUEVO"], labels)).toEqual([{ value: "NUEVO", label: "NUEVO" }]);
  });
});
