import { describe, expect, it } from "vitest";
import { activeHref } from "@/shared/lib/active-href";

describe("destino administrativo activo", () => {
  const hrefs = [
    "/admin",
    "/admin/personas",
    "/admin/personas/importar",
    "/admin/documentos",
    "/admin/comites/a3",
    "/admin/comites/a3/permanencia",
  ];
  it("elige el destino más específico y no activa Inicio en sus descendientes", () => {
    expect(activeHref("/admin", hrefs, "/admin")).toBe("/admin");
    expect(activeHref("/admin/personas/importar", hrefs, "/admin")).toBe(
      "/admin/personas/importar",
    );
    expect(activeHref("/admin/comites/a3/permanencia", hrefs, "/admin")).toBe(
      "/admin/comites/a3/permanencia",
    );
    expect(activeHref("/admin/documentos/id", hrefs, "/admin")).toBe("/admin/documentos");
  });
  it("exige frontera de segmento y no inventa destinos", () => {
    expect(activeHref("/admin/personas-extra", hrefs, "/admin")).toBeUndefined();
    expect(activeHref("/admin/otra", hrefs, "/admin")).toBeUndefined();
    expect(activeHref("/app", hrefs, "/admin")).toBeUndefined();
  });
});
