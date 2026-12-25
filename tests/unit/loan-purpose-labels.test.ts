import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LoanDetails } from "@/app/_ui/LoanDetails";
import { LoanCart } from "@/app/app/inventario/_ui/LoanCart";
import { LOAN_PURPOSES } from "@/modules/inventory";
import { tLabels } from "@/shared/copy";

vi.mock("@/env", () => ({ getEnv: () => ({ APP_TIMEZONE: "America/Bogota" }) }));

/** Las opciones de propósito que ofrece el carrito: su valor y el texto que se lee. */
function purposeOptions(html: string): Record<string, string | undefined> {
  const select = html.match(/<select name="purpose".*?<\/select>/s)?.[0] ?? "";
  return Object.fromEntries(
    [...select.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]),
  );
}

describe("etiquetas de propósito del préstamo por valor (ADR-126)", () => {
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
      createElement(LoanCart, {
        items: [],
        requestKey: "rk-1",
        startsAt: "2026-09-30T10:00",
        endsAt: "2026-09-30T18:00",
        action: noop,
        sources: [{ value: "COMMITTEE_ASSIGNMENT:s-1", label: "Teatro", macro: false, events: [] }],
      }),
    );
    expect(purposeOptions(committeeHtml)).toEqual({
      COMMITTEE_EVENT: expected.COMMITTEE_EVENT,
      OTHER: expected.OTHER,
      EXCEPTION: expected.EXCEPTION,
    });

    const macroHtml = renderToStaticMarkup(
      createElement(LoanCart, {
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
    expect(purposeOptions(macroHtml)).toEqual({
      MACROEVENT: expected.MACROEVENT,
      OTHER: expected.OTHER,
    });
  });
});
