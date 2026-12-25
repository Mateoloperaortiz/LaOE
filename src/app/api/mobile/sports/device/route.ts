import { rejectionMessage } from "@/app/_lib/action";
import { sessionActorContext } from "@/app/_lib/actor";
import { registerSportSurface, removeSportSurface, sportDeviceInput } from "@/modules/comms";
import { nativePushConfigured } from "@/shared/adapters/native-push";
import { t } from "@/shared/copy";
import { mobileActor, mobileJson, mobileWriteAllowed, mobileWriter } from "../../_lib/access";

export async function POST(request: Request) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const parsed = sportDeviceInput.safeParse(await request.json().catch(() => null));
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
    return mobileJson({ error: rejectionMessage(e) }, 409);
  }
}

export async function DELETE(request: Request) {
  const actor = await mobileWriter(request, "/app/deportes");
  if (actor instanceof Response) return actor;
  const body = await request.json().catch(() => null);
  if (typeof body?.matchId !== "string" || !/^[a-z0-9]{1,64}$/.test(body.matchId))
    return mobileJson({ error: t("T-4357") }, 400);
  await removeSportSurface(actor.sessionId, body.matchId);
  return mobileJson({ ok: true });
}
