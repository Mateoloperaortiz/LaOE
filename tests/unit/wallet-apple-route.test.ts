import { expect, vi } from "vitest";
import { GET } from "@/app/api/wallet/apple/route";
import {
  describeWalletRoute,
  getActor,
  issuePass,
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

describeWalletRoute("apple", GET, async () => {
  issuePass.mockResolvedValue(Buffer.from("archivo-sintetico"));
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/vnd.apple.pkpass");
  expect(response.headers.get("content-disposition")).toBe(
    'attachment; filename="carnet-oe.pkpass"',
  );
  expect(await response.text()).toBe("archivo-sintetico");
  expect(response.headers.get("cache-control")).toBe("no-store");
});
