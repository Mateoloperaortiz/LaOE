import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/wallet/apple/route";
import {
  expectClosedWhenOff,
  expectSignInThenCard,
  failing,
  issuePass,
  resetWallet,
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
    await expectClosedWhenOff(GET);
  });
  it("sin sesión manda al ingreso en el origen público y vuelve al carnet con la marca de descarga, sin caché", async () => {
    await expectSignInThenCard(GET);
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
