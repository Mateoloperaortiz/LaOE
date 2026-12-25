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
import { mobileActor, mobileJson, mobileWriteAllowed } from "../_lib/access";

const settings = "/app/ajustes/notificaciones";
export async function GET() {
  const actor = await mobileActor(settings);
  if (actor instanceof Response) return actor;
  return mobileJson({
    ...nativePushConfigured(),
    registered: await hasNativeDevice(actor.personId, actor.sessionId),
  });
}
async function mutate(request: Request, remove: boolean) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const actor = await mobileActor(settings);
  if (actor instanceof Response) return actor;
  const parsed = nativeDeviceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-4357") }, 400);
  try {
    if (remove) await removeNativeDeviceAs(await sessionActorContext(actor), parsed.data);
    else {
      if (!nativePushConfigured()[parsed.data.platform])
        return mobileJson({ error: t("T-1069") }, 503);
      await registerNativeDeviceAs(await sessionActorContext(actor), parsed.data);
    }
    return mobileJson({ ok: true });
  } catch (e) {
    if (e instanceof DomainError)
      return mobileJson({ error: e.message }, e instanceof SubscriptionTakenError ? 409 : 422);
    throw e;
  }
}
export function POST(request: Request) {
  return mutate(request, false);
}
export function DELETE(request: Request) {
  return mutate(request, true);
}
