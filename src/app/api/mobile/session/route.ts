import { z } from "zod";
import { adminAreaRoles } from "@/app/_authz/admin-area";
import {
  closeCurrentSession,
  getActor,
  requestOtp,
  signInWithPassword,
  verifyOtp,
  writeSessionCookie,
} from "@/modules/identity";
import { hasLiveConsent } from "@/modules/people";
import { t } from "@/shared/copy";
import { emailSchema } from "@/shared/lib/email";
import { ipFromHeaders } from "@/shared/lib/request";
import { mobileJson, mobileWriteAllowed } from "../_lib/access";

const login = z.discriminatedUnion("method", [
  z.object({ method: z.literal("requestCode"), email: emailSchema }),
  z.object({
    method: z.literal("code"),
    email: emailSchema,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/),
    remember: z.boolean(),
  }),
  z.object({
    method: z.literal("password"),
    email: emailSchema,
    password: z.string().min(1),
    remember: z.boolean(),
  }),
]);

export async function GET(): Promise<Response> {
  const actor = await getActor();
  if (!actor) return mobileJson({ error: t("T-051") }, 401);
  const { name, firstName, email, access, membershipStatus, isAdmin } = actor;
  const hasConsent = await hasLiveConsent(actor.personId, "MEMBERSHIP");
  const canAccessAdmin = hasConsent && access === "MEMBER" && (await adminAreaRoles(actor)).any;
  return mobileJson({
    personId: actor.personId,
    name,
    firstName,
    email,
    access,
    membershipStatus,
    isAdmin,
    canAccessAdmin,
    hasConsent,
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const parsed = login.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 400);
  const data = parsed.data;
  const ip = ipFromHeaders(request.headers);
  if (data.method === "requestCode") {
    await requestOtp({ email: data.email, purpose: "LOGIN", ip });
    return mobileJson({ ok: true }, 202);
  }

  const { remember } = data;
  const device = { email: data.email, remember, ip, userAgent: request.headers.get("user-agent") };
  if (data.method === "password") {
    const result = await signInWithPassword({ ...device, password: data.password });
    if (!result.ok) {
      return result.reason === "LOCKED"
        ? mobileJson({ error: t("T-2097") }, 429)
        : mobileJson({ error: t("T-2096") }, 401);
    }
    await writeSessionCookie({ token: result.token, expiresAt: result.expiresAt, remember });
  } else {
    const result = await verifyOtp({ ...device, code: data.code });
    if (!result.ok) {
      if (result.reason === "LOCKED") return mobileJson({ error: t("T-050") }, 429);
      const error =
        result.reason === "EXPIRED" ? t("T-048") : t("T-049", { n: result.attemptsLeft });
      return mobileJson({ error }, 401);
    }
    await writeSessionCookie({ token: result.token, expiresAt: result.expiresAt, remember });
  }
  return mobileJson({ ok: true });
}

export async function DELETE(request: Request): Promise<Response> {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  await closeCurrentSession({ ip: ipFromHeaders(request.headers), pushEndpoint: null });
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}
