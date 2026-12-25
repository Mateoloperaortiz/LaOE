import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/wallet/apple/route";
import { safeNextPath } from "@/modules/identity/domain/pure";
import {
  failing,
  getActor,
  issuePass,
  resetWallet,
  walletAvailability,
} from "../helpers/wallet-route";

vi.mock("@/env", () => import("../helpers/wallet-route"));
vi.mock("@/modules/identity", async () => {
  const wallet = await import("../helpers/wallet-route");
  return { getActor: wallet.getActor, ForbiddenError: wallet.ForbiddenError };
});
// El registro es el de verdad: se afirma la línea que sale, ya serializada, y lo que es seguro escribir
// lo decide el módulo (ADR-120). Acá va un solo caso de fallo; la matriz de lo que se registra según el
// error está en `wallet-not-issued.test.ts`.
vi.mock("@/modules/wallet", async () => {
  const { walletFailure } = await import("@/modules/wallet/domain/failure");
  const { walletAvailability, issuePass } = await import("../helpers/wallet-route");
  return { walletAvailability, buildApplePass: issuePass, walletFailure };
});

beforeEach(resetWallet);

describe("ruta Wallet apple", () => {
  it("apagada devuelve 404 sin consultar sesión y sin caché", async () => {
    walletAvailability.mockReturnValue({ apple: false, google: false });
    const response = await GET();
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(getActor).not.toHaveBeenCalled();
    expect(issuePass).not.toHaveBeenCalled();
  });
  it("sin sesión manda al ingreso en el origen público y vuelve al carnet con la marca de descarga, sin caché", async () => {
    getActor.mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "http://sin-redireccion.invalid");
    expect(`${location.origin}${location.pathname}`).toBe("https://oe-sintetica.example/ingresar");
    const next = location.searchParams.get("next") ?? "";
    expect(next).toBe("/app/carnet?descarga=1");
    // El ingreso filtra su destino con `safeNextPath`: el carnet lo pasa; la ruta del pase no.
    expect(safeNextPath(next)).toBe(next);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(issuePass).not.toHaveBeenCalled();
  });
  it("entrega el resultado solo para la persona autenticada", async () => {
    issuePass.mockResolvedValue(Buffer.from("archivo-sintetico"));
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.apple.pkpass");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="carnet-oe.pkpass"',
    );
    expect(await response.text()).toBe("archivo-sintetico");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(issuePass).toHaveBeenCalledWith("persona-sintetica");
  });
  it("el fallo vuelve al carnet sin filtrar el error ni sus secretos al log", async () => {
    const { response, lines } = await failing(GET, new Error("oe2.secreto-de-prueba"));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/app/carnet?error=apple");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.record).toMatchObject({
      level: 50,
      msg: "no se pudo emitir el carnet",
      platform: "APPLE",
      reason: "UNEXPECTED",
      errorType: "Error",
    });
    expect(lines[0]?.line).not.toContain("secreto");
    expect(lines[0]?.line).not.toContain("oe2.");
  });
});
