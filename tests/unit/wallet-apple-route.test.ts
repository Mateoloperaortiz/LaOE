import { expect, vi } from "vitest";
import { GET } from "@/app/api/wallet/apple/route";
import { describeWalletRoute, issuePass } from "../helpers/wallet-route";

vi.mock("@/env", () => import("../helpers/wallet-route"));
vi.mock("@/modules/identity", async () => {
  const { getActor, ForbiddenError } = await import("../helpers/wallet-route");
  return { getActor, ForbiddenError };
});
// El registro y `walletFailure` son los de verdad: lo que es seguro escribir lo decide el módulo
// (ADR-120). Aquí va un solo caso de fallo; la matriz de lo que se registra según el error está en
// `wallet-not-issued.test.ts`.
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
