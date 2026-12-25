import { getEnv } from "@/env";

export const dynamic = "force-dynamic";
export function GET() {
  const prefix = getEnv().MOBILE_IOS_APP_PREFIX;
  return Response.json(
    {
      applinks: {
        details: prefix
          ? [
              {
                appIDs: [`${prefix}.com.oeeafit.mioe`],
                components: [
                  { "/": "/activar/*" },
                  { "/": "/a/*" },
                  { "/": "/app" },
                  { "/": "/app/*" },
                ],
              },
            ]
          : [],
      },
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
