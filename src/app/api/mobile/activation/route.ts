import { z } from "zod";
import {
  consumeAccessGrant,
  passwordProblemText,
  resolveAccessGrant,
  writeSessionCookie,
} from "@/modules/identity";
import { t } from "@/shared/copy";
import { ipFromHeaders } from "@/shared/lib/request";
import { mobileJson, mobileWriteAllowed } from "../_lib/access";

// El token de la junta entra en el cuerpo y nunca en una URL de la API. Mirarlo no lo consume.
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const input = z.discriminatedUnion("method", [
  z.object({ method: z.literal("inspect"), token }),
  z.object({
    method: z.literal("activate"),
    token,
    password: z.string(),
    confirmation: z.string(),
  }),
]);
export async function POST(request: Request) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-2107") }, 400);
  const data = parsed.data;
  if (data.method === "inspect") {
    const grant = await resolveAccessGrant(data.token);
    if (!grant) return mobileJson({ error: t("T-2107") }, 410);
    return mobileJson({ kind: grant.kind, name: grant.name });
  }
  if (data.confirmation !== data.password) return mobileJson({ error: t("T-2109") }, 422);
  const result = await consumeAccessGrant({
    token: data.token,
    password: data.password,
    ip: ipFromHeaders(request.headers),
    userAgent: request.headers.get("user-agent"),
  });
  if (!result.ok) {
    if (result.reason === "INVALID") return mobileJson({ error: t("T-2107") }, 410);
    return mobileJson({ error: passwordProblemText(result.problem) }, 422);
  }
  await writeSessionCookie({ token: result.token, expiresAt: result.expiresAt, remember: true });
  return mobileJson({ ok: true });
}
