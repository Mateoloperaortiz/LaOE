import { describe, expect, it } from "vitest";
import { activationProgress } from "@/app/admin/personas/activacion/progreso";

describe("calcularAvance", () => {
  const rows = [
    { personId: "ana", committeeId: "a3", leftAt: null },
    { personId: "ana", committeeId: "pixel", leftAt: null },
    { personId: "beto", committeeId: "a3", leftAt: null },
    { personId: "caro", committeeId: "pixel", leftAt: null },
  ];
  const eligible = ["ana", "beto", "caro"];

  it("cuenta personas en el total y pertenencias en cada comité", () => {
    const progress = activationProgress(eligible, rows, new Set(["ana"]));

    // Ana está en dos comités y cuenta una sola vez en el total general.
    expect(progress).toMatchObject({ personas: 3, activadas: 1 });
    expect(progress.byCommittee.get("a3")).toEqual({ activadas: 1, total: 2 });
    expect(progress.byCommittee.get("pixel")).toEqual({ activadas: 1, total: 2 });
  });

  it("cuenta a quien puede entrar aunque no tenga comité este semestre", () => {
    // Un honorario sin pertenencias: necesita contraseña y tiene que verse en el total.
    const progress = activationProgress([...eligible, "delia"], rows, new Set(["delia"]));

    expect(progress).toMatchObject({ personas: 4, activadas: 1 });
    expect(progress.byCommittee.get("a3")).toEqual({ activadas: 0, total: 2 });
  });

  it("no cuenta a quien tiene comité pero ya no puede entrar", () => {
    // Una persona retirada conserva su pertenencia histórica y no debe inflar ningún conteo.
    const progress = activationProgress(["ana", "beto"], rows, new Set(["ana", "caro"]));

    expect(progress).toMatchObject({ personas: 2, activadas: 1 });
    expect(progress.byCommittee.get("pixel")).toEqual({ activadas: 1, total: 1 });
  });

  it("no cuenta en el comité a quien ya salió de él", () => {
    // Beto se pasó de A3 a PIXEL: la lista de A3 ya no lo muestra y su chip tampoco lo cuenta.
    const progress = activationProgress(
      eligible,
      [
        ...rows.filter((row) => row.personId !== "beto"),
        { personId: "beto", committeeId: "a3", leftAt: new Date("2026-09-01T15:00:00Z") },
        { personId: "beto", committeeId: "pixel", leftAt: null },
      ],
      new Set(["ana"]),
    );

    expect(progress.byCommittee.get("a3")).toEqual({ activadas: 1, total: 1 });
    expect(progress.byCommittee.get("pixel")).toEqual({ activadas: 1, total: 3 });
  });

  it("un comité sin pertenencias vigentes no muestra contador", () => {
    const progress = activationProgress(
      eligible,
      [{ personId: "beto", committeeId: "ius", leftAt: new Date("2026-09-01T15:00:00Z") }],
      new Set(["beto"]),
    );

    expect(progress.byCommittee.has("ius")).toBe(false);
  });

  it("con nadie activado no inventa nada", () => {
    const progress = activationProgress(eligible, rows, new Set());

    expect(progress).toMatchObject({ personas: 3, activadas: 0 });
    expect(progress.byCommittee.get("a3")).toEqual({ activadas: 0, total: 2 });
  });

  it("ignora credenciales de gente que no está en la lista", () => {
    expect(activationProgress(eligible, rows, new Set(["ana", "fantasma"])).activated).toBe(1);
  });

  it("un término sin gente no revienta", () => {
    expect(activationProgress([], [], new Set(["ana"]))).toMatchObject({ people: 0, activated: 0 });
  });
});
