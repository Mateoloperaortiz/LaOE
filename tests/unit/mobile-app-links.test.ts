import { describe, expect, it, vi } from "vitest";
import { GET as apple } from "@/app/.well-known/apple-app-site-association/route";
import { GET as android } from "@/app/.well-known/assetlinks.json/route";

const config = vi.hoisted(() => ({
  MOBILE_IOS_APP_PREFIX: undefined as string | undefined,
  MOBILE_ANDROID_CERT_SHA256: undefined as string[] | undefined,
}));
vi.mock("@/env", () => ({ getEnv: () => config }));

describe("asociación del dominio con el binario nativo firmado", () => {
  it("declara únicamente el prefijo, la firma y las rutas del binario configurado", async () => {
    expect(await apple().json()).toEqual({ applinks: { details: [] } });
    expect(await android().json()).toEqual([]);
    config.MOBILE_IOS_APP_PREFIX = "TESTTEAM00";
    const fingerprint = new Array(32).fill("AB").join(":");
    config.MOBILE_ANDROID_CERT_SHA256 = [fingerprint];
    const association = await apple().json();
    expect(association.applinks.details).toEqual([
      {
        appIDs: ["TESTTEAM00.com.oeeafit.mioe"],
        components: [{ "/": "/activar/*" }, { "/": "/a/*" }, { "/": "/app" }, { "/": "/app/*" }],
      },
    ]);
    expect(await android().json()).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.oeeafit.mioe",
          sha256_cert_fingerprints: [fingerprint],
        },
      },
    ]);
  });
});
