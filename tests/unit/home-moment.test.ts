import { describe, expect, it } from "vitest";
import { daysUntil, homeMoment } from "@/app/(public)/_ui/home-moment";
import type { PublicEdition } from "@/modules/events";

// ADR-189: el titular de la portada cambia solo. Los días son civiles, en la zona de la app.
const timeZone = "America/Bogota";
const now = new Date("2026-03-10T15:00:00Z"); // martes 10 de marzo, 10:00 a. m. en Bogotá
const admission = { slug: "admision-sintetica", closesAt: null };
const editionAt = (start: string) => ({ startsAt: new Date(start) }) as PublicEdition;

describe("portadaMomento", () => {
  it("la convocatoria abierta manda, aunque haya un evento esta semana", () => {
    expect(
      homeMoment({
        admission,
        nextEdition: editionAt("2026-03-11T15:00:00Z"),
        now,
        timeZone,
      }),
    ).toEqual({ kind: "convocatoria", admission });
  });

  it("es semana de evento desde siete días antes hasta el mismo día", () => {
    const caseOf = (edition: PublicEdition) =>
      homeMoment({ admission: null, nextEdition: edition, now, timeZone });
    const today = editionAt("2026-03-10T23:00:00Z");
    const tomorrow = editionAt("2026-03-11T13:00:00Z");
    const lastDay = editionAt("2026-03-17T23:00:00Z");
    expect(caseOf(today)).toEqual({ kind: "evento", edition: today, days: 0 });
    expect(caseOf(tomorrow)).toEqual({ kind: "evento", edition: tomorrow, days: 1 });
    expect(caseOf(lastDay)).toEqual({ kind: "evento", edition: lastDay, days: 7 });
    expect(caseOf(editionAt("2026-03-18T13:00:00Z"))).toEqual({ kind: "semestre" });
  });

  it("sin convocatoria ni edición cercana, es el resto del semestre", () => {
    expect(homeMoment({ admission: null, nextEdition: null, now, timeZone })).toEqual({
      kind: "semestre",
    });
  });
});

describe("diasHasta", () => {
  it("cuenta días civiles de la zona de la app, no periodos de 24 horas", () => {
    // 11:30 p. m. del martes en Bogotá ya es miércoles en UTC: sigue siendo hoy.
    expect(daysUntil(new Date("2026-03-11T04:30:00Z"), now, timeZone)).toBe(0);
    // 12:30 a. m. del miércoles en Bogotá: mañana, aunque falten menos de 24 horas.
    expect(daysUntil(new Date("2026-03-11T05:30:00Z"), now, timeZone)).toBe(1);
    expect(daysUntil(new Date("2026-03-09T15:00:00Z"), now, timeZone)).toBe(-1);
  });
});
