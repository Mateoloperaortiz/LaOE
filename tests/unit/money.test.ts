import { describe, expect, it } from "vitest";
import { proposalTitle } from "@/modules/finance";
import { formatExactMoney, formatMoney } from "@/shared/lib/money";

// En Intl("es-CO") el espacio tras "$" es NBSP (\u00a0). Normalizamos espacios al comparar lo legible.
const visible = (value: string) => value.replace(/\u00a0/g, " ");

describe("formato de montos en presupuestos (formatExactMoney)", () => {
  it.each([
    [0, "$ 0"],
    [-0, "$ 0"],
    [-0.001, "$ 0"],
    [0.004, "$ 0"],
    [400, "$ 400"],
    [1_000, "$ 1.000"],
    [1_000_000, "$ 1.000.000"],
    [99.999, "$ 100"],
    [-200, "-$ 200"],
  ])("sin centavos cuando el monto es entero (%s → %s)", (amount, expected) => {
    expect(visible(formatExactMoney(amount))).toBe(expected);
  });

  it.each([
    [0.005, "$ 0,01"],
    [0.5, "$ 0,50"],
    [1_000_000.5, "$ 1.000.000,50"],
    [1_000_000.05, "$ 1.000.000,05"],
    [1_000_000.55, "$ 1.000.000,55"],
    [100.1 + 0.2, "$ 100,30"],
    [-200.5, "-$ 200,50"],
  ])("con dos decimales cuando el monto tiene centavos (%s → %s)", (amount, expected) => {
    expect(visible(formatExactMoney(amount))).toBe(expected);
  });

  it("formatMoney conserva el redondeo a pesos enteros para patrocinios", () => {
    expect(visible(formatMoney(1_000_000.5))).toBe("$ 1.000.001");
  });

  it("los títulos de propuestas de compra y traslado muestran centavos solo cuando existen", () => {
    expect(
      visible(
        proposalTitle({
          kind: "PURCHASE",
          lineId: "l1",
          lineName: "Logística",
          plannedOn: "2026-09-13",
          amount: 1_000_000,
          description: "Sonido",
          supplier: "",
        }),
      ),
    ).toBe("Sonido · $ 1.000.000");
    expect(
      visible(
        proposalTitle({
          kind: "PURCHASE",
          lineId: "l1",
          lineName: "Logística",
          plannedOn: "2026-09-13",
          amount: 1_000_000.5,
          description: "Sonido",
          supplier: "",
        }),
      ),
    ).toBe("Sonido · $ 1.000.000,50");
    expect(
      visible(
        proposalTitle({
          kind: "TRANSFER",
          fromLineId: "l1",
          fromName: "Luces",
          toLineId: "l2",
          toName: "Sonido",
          amount: 250.5,
          reason: "Ajuste",
          approvalId: "ev1",
          eventTitle: "Obra",
          eventOn: "2026-10-01",
        }),
      ),
    ).toBe("Luces → Sonido · $ 250,50");
  });
});
