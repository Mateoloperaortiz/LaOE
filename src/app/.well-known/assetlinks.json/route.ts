import { getEnv } from "@/env";

export const dynamic = "force-dynamic";
export function GET() {
  const fingerprints = getEnv().MOBILE_ANDROID_CERT_SHA256;
  return Response.json(
    fingerprints?.length
      ? [
          {
            relation: ["delegate_permission/common.handle_all_urls"],
            target: {
              namespace: "android_app",
              package_name: "com.oeeafit.mioe",
              sha256_cert_fingerprints: fingerprints,
            },
          },
        ]
      : [],
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
