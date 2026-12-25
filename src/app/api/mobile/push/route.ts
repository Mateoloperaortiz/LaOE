import { sessionActorContext } from "@/app/_lib/actor";
import {
  hasNativeDevice,
  nativeDeviceSchema,
  registerNativeDeviceAs,
  removeNativeDeviceAs,
  SubscriptionTakenError,
} from "@/modules/comms";
import { nativePushConfigured } from "@/shared/adapters/native-push";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { mobileActor, mobileJson, mobileWriter } from "../_lib/access";

const settingsPath = "/app/ajustes/notificaciones";
export async function GET() {
  const actor = await mobileActor(settingsPath);
  if (actor instanceof Response) return actor;
  return mobileJson({
    ...nativePushConfigured(),
    registered: await hasNativeDevice(actor.personId, actor.sessionId),
  });
}
async function changeDevice(request: Request, change: "register" | "remove") {
  const actor = await mobileWriter(request, settingsPath);
  if (actor instanceof Response) return actor;
  const parsed = nativeDeviceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 400);
  try {
    if (change === "register" && !nativePushConfigured()[parsed.data.platform])
      return mobileJson({ error: t("T-1069") }, 503);
    const run = change === "register" ? registerNativeDeviceAs : removeNativeDeviceAs;
    await run(await sessionActorContext(actor), parsed.data);
    return mobileJson({ ok: true });
  } catch (e) {
    if (e instanceof DomainError)
      return mobileJson({ error: e.message }, e instanceof SubscriptionTakenError ? 409 : 422);
    throw e;
  }
}
export function POST(request: Request) {
  return changeDevice(request, "register");
}
export function DELETE(request: Request) {
  return changeDevice(request, "remove");
}
