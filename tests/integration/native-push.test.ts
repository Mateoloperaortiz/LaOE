import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  deliverNotification,
  hasNativeDevice,
  listSubscriptionsFor,
  registerNativeDeviceAs,
  removeNativeDeviceAs,
  SubscriptionTakenError,
  setPushSenderForTests,
} from "@/modules/comms";
import { signOut } from "@/modules/identity";
import { createSession } from "@/modules/identity/domain/session";
import { session } from "@/modules/identity/schema";
import type { PushOutcome } from "@/shared/adapters/pusher";
import { seedMember } from "../factories";
import { truncateAll } from "./db";

const ios = { platform: "ios" as const, token: "a3".repeat(32) };
const android = { platform: "android" as const, token: "sintetico-fcm-token-1234:abc" };
async function device(personId: string) {
  const issued = await createSession(getDb(), {
    personId,
    remember: true,
    userAgent: null,
    ip: null,
  });
  return { personId, ip: null, sessionId: issued.sessionId, token: issued.token };
}
describe("push de la instalación iOS o Android", () => {
  beforeEach(truncateAll);
  afterEach(() => setPushSenderForTests(undefined));
  afterAll(closeDb);
  it("rota el token, reubica una reinstalación propia y retira la suscripción al salir", async () => {
    const member = await seedMember("instalacion@example.org");
    const first = await device(member);
    const second = await device(member);
    await registerNativeDeviceAs(first, ios);
    await registerNativeDeviceAs(first, { ...ios, token: "ab".repeat(32) });
    expect(await listSubscriptionsFor(member)).toHaveLength(1);
    const outsider = await device(await seedMember("otra@example.org"));
    await expect(
      registerNativeDeviceAs(outsider, { ...ios, token: "ab".repeat(32) }),
    ).rejects.toBeInstanceOf(SubscriptionTakenError);
    await registerNativeDeviceAs(second, { ...ios, token: "ab".repeat(32) });
    expect(await hasNativeDevice(member, first.sessionId)).toBe(false);
    expect(await hasNativeDevice(member, second.sessionId)).toBe(true);
    await removeNativeDeviceAs(first, { ...ios, token: "ab".repeat(32) });
    await signOut(first.token, { pushEndpoint: null, ip: null });
    expect(await hasNativeDevice(member, second.sessionId)).toBe(true);
    await signOut(second.token, { pushEndpoint: null, ip: null });
    expect(await listSubscriptionsFor(member)).toEqual([]);
  });
  it("la expiración retira al equipo del envío antes de que se limpie la fila de sesión", async () => {
    const member = await seedMember("sesion.vencida@example.org");
    const actor = await device(member);
    await registerNativeDeviceAs(actor, ios);
    await getDb()
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(session.id, actor.sessionId));
    const sender = vi.fn();
    setPushSenderForTests(sender);
    const result = await deliverNotification({
      kind: "ANNOUNCEMENT",
      title: "A",
      body: "B",
      recipients: [{ personId: member }],
      url: "/app",
      dedupeKey: "test-vencida",
    });
    expect(sender).not.toHaveBeenCalled();
    expect(result.withoutDevice).toBe(1);
    expect(await hasNativeDevice(member, actor.sessionId)).toBe(true);
  });
  it("envía un aviso genérico y reintenta por dispositivo conservando el éxito previo", async () => {
    const member = await seedMember("notificacion@example.org");
    await registerNativeDeviceAs(await device(member), android);
    await registerNativeDeviceAs(await device(member), ios);
    const seen: string[] = [];
    let failedOnce = false;
    setPushSenderForTests(async (record, payload): Promise<PushOutcome> => {
      expect(payload.url).toBe("/app/avisos");
      expect(JSON.stringify(payload)).not.toContain("dato privado");
      seen.push(record.nativePlatform ?? "web");
      if (record.nativePlatform === "android" && !failedOnce) {
        failedOnce = true;
        return { ok: false, gone: false, statusCode: 503, error: "temporal" };
      }
      return { ok: true, statusCode: 200 };
    });
    const notice = {
      kind: "ANNOUNCEMENT",
      title: "dato privado",
      body: "dato privado",
      recipients: [{ personId: member }],
      url: "/app/cartelera/privada",
      dedupeKey: "test-nativo",
    };
    expect((await deliverNotification(notice)).retryableDevices).toBe(1);
    expect((await deliverNotification(notice)).retryableDevices).toBe(0);
    expect(seen.filter((p) => p === "ios")).toHaveLength(1);
    expect(seen.filter((p) => p === "android")).toHaveLength(2);
  });
  it("un token retirado en el proveedor desaparece; el control del cliente solo ve su huella", async () => {
    const member = await seedMember("retirada@example.org");
    await registerNativeDeviceAs(await device(member), ios);
    expect(JSON.stringify(await listSubscriptionsFor(member))).not.toContain(ios.token);
    const sender = vi.fn(
      async (): Promise<PushOutcome> => ({
        ok: false,
        gone: true,
        statusCode: 410,
        error: "expiró",
      }),
    );
    setPushSenderForTests(sender);
    const result = await deliverNotification({
      kind: "ANNOUNCEMENT",
      title: "A",
      body: "B",
      recipients: [{ personId: member }],
      url: "/app",
      dedupeKey: "test-retirada",
    });
    expect(sender).toHaveBeenCalledTimes(1);
    expect(result.removedDevices).toBe(1);
    expect(await listSubscriptionsFor(member)).toHaveLength(0);
  });
});
