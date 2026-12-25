import { sessionActorContext } from "@/app/_lib/actor";
import { registerSportSurface, removeSportSurface, sportDeviceInput } from "@/modules/comms";
import { nativePushConfigured } from "@/shared/adapters/native-push";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../../_lib/access";

export async function POST(req: Request) {
  if (!mobileWriteAllowed(req)) return mobileJson({ error: t("T-412") }, 403);
  const parsed = sportDeviceInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 400);
  const input = parsed.data;
  const actor =
    input.kind === "ios-update" && input.registrationKey
      ? null
      : await mobileActor("/app/deportes");
  if (actor instanceof Response) return actor;
  if (!nativePushConfigured()[input.kind === "android" ? "android" : "ios"])
    return mobileJson({ error: t("T-1069") }, 503);
  try {
    await registerSportSurface(actor && (await sessionActorContext(actor)), input);
    return mobileJson({ ok: true });
  } catch (e) {
    if (e instanceof DomainError) return mobileJson({ error: e.message }, 409);
    throw e;
  }
}

export async function DELETE(req: Request) {
  if (!mobileWriteAllowed(req)) return mobileJson({ error: t("T-412") }, 403);
  const actor = await mobileActor("/app/deportes");
  if (actor instanceof Response) return actor;
  const body = await req.json().catch(() => null);
  if (typeof body?.matchId !== "string" || !/^[a-z0-9]{1,64}$/.test(body.matchId))
    return mobileJson({ error: t("T-4357") }, 400);
  await removeSportSurface(actor.sessionId, body.matchId);
  return mobileJson({ ok: true });
}
