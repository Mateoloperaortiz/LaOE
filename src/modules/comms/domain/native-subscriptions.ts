import { createHash } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type Actor, runCommand } from "@/db/tx";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { pushSubscription } from "../schema";
import {
  addDevice,
  lockPersonDevices,
  reachedDeviceLimit,
  removeDevices,
  SubscriptionTakenError,
} from "./subscriptions";

export const appleToken = z
  .string()
  .min(32)
  .max(512)
  .regex(/^(?:[a-f\d]{2})+$/i)
  .transform((v) => v.toLowerCase());
export const androidToken = z
  .string()
  .min(16)
  .max(2048)
  .regex(/^[A-Za-z0-9_.:-]+$/);

export const nativeDeviceSchema = z.discriminatedUnion("platform", [
  z.object({
    platform: z.literal("ios"),
    token: appleToken,
  }),
  z.object({
    platform: z.literal("android"),
    token: androidToken,
  }),
]);
type Device = z.infer<typeof nativeDeviceSchema>;

/** El valor que comparte la tabla con las vistas web es una huella. El token solo lo lee el envío. */
function fingerprint(device: Device) {
  return `${device.platform}:${createHash("sha256").update(device.token).digest("hex")}`;
}

export async function hasNativeDevice(personId: string, sessionId: string) {
  const [item] = await getDb()
    .select({ id: pushSubscription.id })
    .from(pushSubscription)
    .where(
      and(eq(pushSubscription.personId, personId), eq(pushSubscription.nativeSessionId, sessionId)),
    )
    .limit(1);
  return Boolean(item);
}

export async function registerNativeDeviceAs(actor: Actor & { sessionId: string }, input: Device) {
  const parsed = nativeDeviceSchema.parse(input);
  const personId = actor.personId;
  if (!personId) throw new DomainError(t("T-051"));
  const endpoint = fingerprint(parsed);
  return runCommand(actor, async (ctx) => {
    await lockPersonDevices(ctx.tx, personId);
    const [existing] = await ctx.tx
      .select({ id: pushSubscription.id, personId: pushSubscription.personId })
      .from(pushSubscription)
      .where(eq(pushSubscription.endpoint, endpoint));
    if (existing && existing.personId !== personId) throw new SubscriptionTakenError();
    // Rotar un token quita el anterior en la misma transacción. Un reingreso del mismo titular
    // mueve el mismo dispositivo a su sesión nueva; cerrar la anterior no retira la nueva.
    await ctx.tx
      .delete(pushSubscription)
      .where(
        and(
          eq(pushSubscription.personId, personId),
          eq(pushSubscription.nativeSessionId, actor.sessionId),
          ne(pushSubscription.endpoint, endpoint),
        ),
      );
    if (existing) {
      await ctx.tx
        .update(pushSubscription)
        .set({ nativeSessionId: actor.sessionId, lastSeenAt: new Date() })
        .where(eq(pushSubscription.id, existing.id));
      return;
    }
    if (await reachedDeviceLimit(ctx.tx, personId)) throw new DomainError(t("T-3209"));
    await addDevice(
      ctx,
      {
        personId,
        endpoint,
        nativePlatform: parsed.platform,
        nativeToken: parsed.token,
        nativeSessionId: actor.sessionId,
        userAgent: parsed.platform === "ios" ? "Mi OE (iOS)" : "Mi OE (Android)",
      },
      { platform: parsed.platform },
    );
  });
}

export async function removeNativeDeviceAs(actor: Actor & { sessionId: string }, device: Device) {
  if (!actor.personId) throw new DomainError(t("T-051"));
  const personId = actor.personId;
  const endpoint = fingerprint(nativeDeviceSchema.parse(device));
  await runCommand(actor, (ctx) =>
    removeDevices(
      ctx,
      personId,
      and(
        eq(pushSubscription.nativeSessionId, actor.sessionId),
        eq(pushSubscription.endpoint, endpoint),
      ),
    ),
  );
}
