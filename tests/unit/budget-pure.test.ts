import { describe, expect, it } from "vitest";
import {
  availableOf,
  monthKey,
  openingBlocker,
  sanctioned,
  summarizeLines,
  totalsOf,
} from "@/modules/finance/domain/budget-pure";

// Presupuesto del comité sin I/O (ADR-059, ADR-060).

const lines = [
  { id: "a", name: "Logística", assigned: 1000, sortOrder: 2 },
  { id: "b", name: "Alimentación", assigned: 500, sortOrder: 1 },
];
const expenses = [
  { lineId: "a", amount: 200 },
  { lineId: "a", amount: 50.5 },
];
const transfers = [{ fromLineId: "a", toLineId: "b", amount: 100 }];
const movements = { lines, expenses, transfers, committed: [] };

describe("presupuesto por rubros", () => {
  it("disponible = asignado + recibido − trasladado − gastado, en el orden de los rubros", () => {
    const summary = summarizeLines(movements, 0);
    expect(summary.map((line) => line.name)).toEqual(["Alimentación", "Logística"]);
    expect(summary[1]).toMatchObject({
      assigned: 1000,
      spent: 250.5,
      transferredIn: 0,
      transferredOut: 100,
      available: 649.5,
    });
    expect(summary[0]).toMatchObject({ assigned: 500, transferredIn: 100, available: 600 });
    expect(availableOf("a", movements, 0)).toBe(649.5);
    expect(totalsOf(summary)).toEqual({
      assigned: 1500,
      spent: 250.5,
      committed: 0,
      available: 1249.5,
    });
  });

  it("lo comprometido por compras aprobadas sin pago descuenta el disponible de su rubro (ADR-207)", () => {
    const committed = [
      { lineId: "a", amount: 300 },
      { lineId: "a", amount: 49.5 },
    ];
    const summary = summarizeLines({ ...movements, committed }, 0);
    expect(summary[1]).toMatchObject({ spent: 250.5, committed: 349.5, available: 300 });
    expect(summary[0]).toMatchObject({ committed: 0, available: 600 });
    expect(availableOf("a", { ...movements, committed }, 0)).toBe(300);
    expect(totalsOf(summary)).toEqual({
      assigned: 1500,
      spent: 250.5,
      committed: 349.5,
      available: 900,
    });
  });

  it("la sanción del 10 % descuenta lo asignado (Regl. art. 67)", () => {
    expect(sanctioned(1000, 10)).toBe(900);
    expect(sanctioned(333.33, 10)).toBe(300);
    expect(sanctioned(1000, 0)).toBe(1000);
    expect(
      summarizeLines({ lines, expenses: [], transfers: [], committed: [] }, 10)[1]?.available,
    ).toBe(900);
  });

  it("se abre con las dos aprobaciones y al menos un rubro; el mes sale de la fecha", () => {
    expect(
      openingBlocker({
        studentDevelopmentApprovedOn: null,
        vpFinanceApprovedOn: "2026-01-10",
        lines: 2,
      }),
    ).toBe("T-2290");
    expect(
      openingBlocker({
        studentDevelopmentApprovedOn: "2026-01-09",
        vpFinanceApprovedOn: "2026-01-10",
        lines: 0,
      }),
    ).toBe("T-2291");
    expect(
      openingBlocker({
        studentDevelopmentApprovedOn: "2026-01-09",
        vpFinanceApprovedOn: "2026-01-10",
        lines: 1,
      }),
    ).toBeNull();
    expect(monthKey("2026-09-13")).toBe("2026-09");
  });
});
