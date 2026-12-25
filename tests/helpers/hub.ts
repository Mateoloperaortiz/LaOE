import { NextRequest } from "next/server";

// Un pedido del hub de capitanes (ADR-096), como lo manda DÍAS.
export const DIAS = "https://dias.oeeafit.com";

/** @public `@/env`: DÍAS es el único origen con acceso. */
export const getEnv = () => ({ PUBLIC_API_ORIGINS: [DIAS], APP_URL: "https://oeeafit.com" });

export const hubSession = {
  competitionId: "comp1abcdefgh",
  teamId: "team1abcdefgh",
  codeIssuedAt: 1,
  expiresAt: Date.now() + 60_000,
};

export function hubRequest(
  path: string,
  init: { method?: string; origin?: string; json?: unknown; cookie?: string } = {},
): NextRequest {
  const headers = new Headers();
  if (init.origin) headers.set("origin", init.origin);
  if (init.json !== undefined) headers.set("content-type", "application/json");
  if (init.cookie) headers.set("cookie", `oe_capitanes=${init.cookie}`);
  return new NextRequest(`https://oeeafit.com/api/v1/the-games/hub${path}`, {
    method: init.method ?? "GET",
    headers,
    ...(init.json !== undefined ? { body: JSON.stringify(init.json) } : {}),
  });
}
