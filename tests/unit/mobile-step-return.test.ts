import { describe, expect, it } from "vitest";
import { stepDestination, stepReturnKey } from "@/app/api/mobile/_lib/step-return";

describe("destino del paso de seguridad móvil", () => {
  it("vuelve a la operación de cancelación de la ocasión exacta", () => {
    const id = "abc123def456";
    expect(stepReturnKey(`ocasion-${id}`)).toBe(`ocasion-${id}`);
    expect(stepDestination(`ocasion-${id}`)).toBe(`/admin/ocasiones/${id}?accion=cancelar`);
    expect(stepDestination("ocasion-asamblea-2026")).toBe(
      "/admin/ocasiones/asamblea-2026?accion=cancelar",
    );
    expect(stepDestination("sesiones")).toBe("/app/ajustes/sesiones");
  });
  it("descarta destinos ajenos o que contienen otra ruta", () => {
    for (const value of [
      undefined,
      "//otro.test",
      "ocasion-../persona",
      "ocasion-",
      `ocasion-${"a".repeat(65)}`,
      "ocasion-abc123def456?accion=otra",
    ])
      expect(stepDestination(value)).toBe("/app/ajustes/privacidad");
  });
});
