import { createId } from "@paralleldrive/cuid2";
import { describe, expect, it } from "vitest";
import {
  allowedBrandUpdates,
  briefSchema,
  checkBrief,
  checkProgress,
  progressSchema,
} from "@/modules/crm/domain/brand-commitments-pure";
import { BRAND_STATUSES, BRAND_UPDATES } from "@/modules/crm/schema";
import { t, tLabels } from "@/shared/copy";

const today = "2026-09-13";
const brief = briefSchema.parse({
  id: createId(),
  brand: "Marca de prueba",
  committeeId: "comite",
  title: "Pieza de prueba",
  channel: "Redes",
  freeRein: true,
  marketingId: "uno",
  liaisonId: "dos",
  dueOn: today,
  agreementRef: "Minuta 1",
});

describe("compromisos posteriores a la firma", () => {
  it("distingue el encargo, los ajustes y la confirmación de RP", () => {
    expect(allowedBrandUpdates("PENDING", { marketing: true, liaison: false })).toEqual({
      START: "IN_PROGRESS",
      NOTE: "PENDING",
    });
    expect(allowedBrandUpdates("DELIVERED", { marketing: true, liaison: false })).toEqual({
      NOTE: "DELIVERED",
    });
    expect(allowedBrandUpdates("DELIVERED", { marketing: false, liaison: true })).toEqual({
      NOTE: "DELIVERED",
      CONFIRM: "CONFIRMED",
      REQUEST_CHANGES: "IN_PROGRESS",
    });
    expect(allowedBrandUpdates("CONFIRMED", { marketing: true, liaison: true })).toEqual({
      NOTE: "CONFIRMED",
    });
    for (const status of BRAND_STATUSES)
      expect(allowedBrandUpdates(status, { marketing: false, liaison: false })).toEqual({
        NOTE: status,
      });
    expect(tLabels("T-5563", BRAND_STATUSES)).toHaveProperty("CONFIRMED");
    expect(tLabels("T-5564", BRAND_UPDATES)).toHaveProperty("REQUEST_CHANGES");
  });
  it("pide una sola referencia firmada y una sola modalidad creativa", () => {
    expect(checkBrief(brief, today, today)).toBe(today);
    expect(() => checkBrief(brief, undefined, today)).toThrow(t("T-5574"));
    expect(() => checkBrief({ ...brief, contractId: "otro" }, today, today)).toThrow(t("T-5574"));
    expect(() => checkBrief({ ...brief, dueOn: "2026-09-12" }, today, today)).toThrow(t("T-5575"));
    expect(() => checkBrief(brief, today, "2026-09-12")).toThrow(t("T-5575"));
    expect(() => checkBrief({ ...brief, freeRein: false }, today, today)).toThrow(t("T-5577"));
    expect(() => checkBrief({ ...brief, requirements: "Texto" }, today, today)).toThrow(
      t("T-5577"),
    );
    expect(briefSchema.safeParse({ ...brief, dueOn: "2026-02-30" }).success).toBe(false);
  });
  it.each([
    undefined,
    "javascript:alert(1)",
    "https://usuario:clave@example.test/",
    "http://example.test",
    "dato",
  ])("descarta evidencia ausente o insegura (%s)", (url) => {
    const data = progressSchema.parse({
      id: "uno",
      kind: "DELIVER",
      revision: 1,
      evidenceUrl: url,
    });
    expect(() => checkProgress(data)).toThrow(t("T-5578"));
  });
  it("pide comentarios para devolver o dejar notas y reserva las pruebas para entregas", () => {
    for (const kind of ["NOTE", "REQUEST_CHANGES"]) {
      const data = progressSchema.parse({ id: "uno", kind, revision: 1, body: "   " });
      expect(() => checkProgress(data)).toThrow(t("T-5580"));
      expect(() => checkProgress({ ...data, body: "Texto", creativeId: "otra" })).toThrow(
        t("T-5578"),
      );
    }
  });
});
