import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Carrito } from "@/app/app/inventario/_ui/Carrito";
import { LoanDetails } from "@/app/app/inventario/_ui/LoanDetails";
import { LOAN_PURPOSES } from "@/modules/inventory";
import { tLabels } from "@/shared/copy";

vi.mock("@/env", () => ({ getEnv: () => ({ APP_TIMEZONE: "America/Bogota" }) }));

describe("etiquetas de propósito del préstamo por valor (ADR-126)", () => {
  it("LoanDetails y Carrito leen T-5220 con tLabels y no por posición desde T-5189", () => {
    const details = readFileSync("src/app/app/inventario/_ui/LoanDetails.tsx", "utf8");
    const carrito = readFileSync("src/app/app/inventario/_ui/Carrito.tsx", "utf8");
    expect(details).toContain('tLabels("T-5220", LOAN_PURPOSES)');
    expect(details).not.toContain("l[2]");
    expect(carrito).toContain('tLabels("T-5220", LOAN_PURPOSES)');
    expect(carrito).not.toContain("labels[2]");
    expect(carrito).not.toContain("labels[3]");
  });

  it("LoanDetails muestra la etiqueta de cada propósito del modelo", () => {
    const expected = tLabels("T-5220", LOAN_PURPOSES);
    for (const purpose of LOAN_PURPOSES) {
      const html = renderToStaticMarkup(
        createElement(LoanDetails, {
          row: {
            id: "loan-1",
            title: "Jornada de prueba",
            scopeLabel: "Comité de prueba",
            requesterId: "p-1",
            requesterName: "Ana Prueba",
            purpose,
            status: "PENDING",
            eventApprovalId: null,
            eventStartsOn: "2026-10-01",
            eventEndsOn: "2026-10-02",
            startsAt: new Date("2026-09-30T15:00:00Z"),
            endsAt: new Date("2026-10-08T05:00:00Z"),
            minutes: "Acta de planeación",
            supportingRecord: "",
            lateReason: "",
            lines: [{ itemId: "i-1", name: "Mesa", quantity: 1 }],
            fingerprint: "fp-1",
            sourceKind: "COMMITTEE_ASSIGNMENT",
            sourceId: "s-1",
            committeeId: "c-1",
            editionId: null,
            requestedAt: new Date("2026-09-16T15:00:00Z"),
            decidedById: null,
            decidedByName: undefined,
            decidedAt: null,
            decidedAs: null,
            decisionNote: "",
          },
        }),
      );
      expect(html).toContain(expected[purpose]);
    }
  });

  it("Carrito muestra las opciones de comité y de macroevento con las etiquetas de T-5220", () => {
    const expected = tLabels("T-5220", LOAN_PURPOSES);
    const noop = async () => {};
    const committeeHtml = renderToStaticMarkup(
      createElement(Carrito, {
        items: [],
        requestKey: "rk-1",
        startsAt: "2026-09-30T10:00",
        endsAt: "2026-09-30T18:00",
        action: noop,
        sources: [{ value: "COMMITTEE_ASSIGNMENT:s-1", label: "Teatro", macro: false, events: [] }],
      }),
    );
    expect(committeeHtml).toContain(`value="COMMITTEE_EVENT"`);
    expect(committeeHtml).toContain(expected.COMMITTEE_EVENT);
    expect(committeeHtml).toContain(expected.OTHER);
    expect(committeeHtml).toContain(expected.EXCEPTION);

    const macroHtml = renderToStaticMarkup(
      createElement(Carrito, {
        items: [],
        requestKey: "rk-2",
        startsAt: "2026-09-30T10:00",
        endsAt: "2026-09-30T18:00",
        action: noop,
        sources: [
          { value: "MACROEVENT_APPOINTMENT:s-2", label: "Inventiva", macro: true, events: [] },
        ],
      }),
    );
    expect(macroHtml).toContain(`value="MACROEVENT"`);
    expect(macroHtml).toContain(expected.MACROEVENT);
    expect(macroHtml).toContain(expected.OTHER);
  });
});
