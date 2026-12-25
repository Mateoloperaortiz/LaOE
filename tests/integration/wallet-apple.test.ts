import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { type Env, getEnv } from "@/env";
import { ForbiddenError, getCarnetCredential, rotateCarnetTokenAs } from "@/modules/identity";
import { buildApplePass } from "@/modules/wallet/domain/apple";
import { walletFailure } from "@/modules/wallet/domain/failure";
import { listPassesFor } from "@/modules/wallet/domain/passes";
import * as appleAdapter from "@/shared/adapters/apple-pass";
import { seedMember, seedMembership, seedPerson, seedTerm } from "../factories";
import { unzip } from "../helpers/zip";
import { truncateAll } from "./db";
import { walletActor } from "./wallet-fixtures";

describe("emisión Apple Wallet", () => {
  let original: Env;
  beforeEach(async () => {
    original = { ...getEnv() };
    await truncateAll();
  });
  afterEach(() => {
    Object.assign(getEnv(), original);
    vi.restoreAllMocks();
  });
  afterAll(closeDb);

  it("firma un pkpass real y registra la revisión que contiene su QR", async () => {
    const personId = await seedMember("apple-wallet@eafit.edu.co", {
      firstName: "Alma",
      lastName: "Sintética",
    });
    const bytes = await buildApplePass(personId);
    expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const files = unzip(bytes);
    expect([...files.keys()]).toEqual(
      expect.arrayContaining(["pass.json", "manifest.json", "signature", "icon.png", "logo.png"]),
    );
    const passJson = JSON.parse(files.get("pass.json")?.toString() ?? "{}");
    const credential = await getCarnetCredential(personId);
    expect(passJson).toMatchObject({
      serialNumber: personId,
      passTypeIdentifier: "pass.test.oe",
      sharingProhibited: true,
      barcodes: [{ format: "PKBarcodeFormatQR", message: credential?.token }],
      generic: { primaryFields: [{ key: "member", value: "Alma Sintética" }] },
    });
    const hashes = [...files]
      .filter(([name]) => name !== "manifest.json" && name !== "signature")
      .map(([name, content]) => [name, createHash("sha1").update(content).digest("hex")]);
    expect(JSON.parse(files.get("manifest.json")?.toString() ?? "{}")).toEqual(
      Object.fromEntries(hashes),
    );
    expect(files.get("signature")?.length).toBeGreaterThan(100);
    const [record] = await listPassesFor(personId);
    expect(record).toMatchObject({
      platform: "APPLE",
      walletEpoch: credential?.walletEpoch,
      tokenRevision: credential?.revision,
    });
    expect(record?.issuedAt).toBeInstanceOf(Date);
    await buildApplePass(personId);
    expect(await listPassesFor(personId)).toHaveLength(1);
    expect((await listPassesFor(personId))[0]?.issuedAt).toEqual(record?.issuedAt);
  });

  it("no entrega ni registra un pase si el QR rota durante la firma", async () => {
    const personId = await seedMember("apple-carrera@eafit.edu.co");
    const realSign = appleAdapter.signPass;
    vi.spyOn(appleAdapter, "signPass").mockImplementationOnce(async (input) => {
      const result = await realSign(input);
      await rotateCarnetTokenAs(walletActor(personId));
      return result;
    });
    await expect(buildApplePass(personId)).rejects.toMatchObject({
      reason: "CHANGED_DURING_ISSUE",
      message: expect.stringContaining("QR cambió"),
    });
    expect(await listPassesFor(personId)).toEqual([]);
    expect((await getCarnetCredential(personId))?.revision).toBe(2);
  });

  it("a quien está en licencia no se le emite, y la ruta no lo cuenta como fallo", async () => {
    // Lo que llega a la ruta es el `ForbiddenError` de la reserva de la credencial (ADR-120).
    const personId = await seedPerson("apple-en-licencia@eafit.edu.co");
    await seedMembership(personId, await seedTerm(), "ON_LEAVE");
    const rejection: unknown = await buildApplePass(personId).catch((e) => e);
    expect(rejection).toBeInstanceOf(ForbiddenError);
    expect(walletFailure(rejection)).toEqual({ reason: "REFUSED", errorType: "ForbiddenError" });
    expect(await listPassesFor(personId)).toEqual([]);
  });

  it("un certificado que no firma llega a la ruta con su motivo, sin el error del proveedor", async () => {
    const personId = await seedMember("apple-no-firma@eafit.edu.co");
    getEnv().APPLE_PASS_CERT_BASE64 = Buffer.from("certificado-sintetico").toString("base64");
    const rejection: unknown = await buildApplePass(personId).catch((e) => e);
    expect(walletFailure(rejection)).toEqual({ reason: "SIGNING_FAILED" });
    expect(await listPassesFor(personId)).toEqual([]);
  });

  it("sin configuración no crea ni token ni registro", async () => {
    const personId = await seedMember("apple-apagado@eafit.edu.co");
    delete getEnv().APPLE_PASS_TYPE_ID;
    await expect(buildApplePass(personId)).rejects.toMatchObject({
      reason: "NOT_CONFIGURED",
      message: expect.stringContaining("no está configurado"),
    });
    expect(await listPassesFor(personId)).toEqual([]);
    expect(await getCarnetCredential(personId)).toBeNull();
  });
});
