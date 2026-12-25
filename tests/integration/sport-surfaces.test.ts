import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { registerSportSurface } from "@/modules/comms";
import { deliverSportSurfaces } from "@/modules/comms/domain/sport-surfaces";
import { sportSurfaceDevice } from "@/modules/comms/schema";
import { createSession } from "@/modules/identity/domain/session";
import { session } from "@/modules/identity/schema";
import { changeSportMatchAs } from "@/modules/participation";
import { person } from "@/modules/people/schema";
import { sendSportPush } from "@/shared/adapters/native-push";
import { seedConsent, seedMember, seedOccasion, seedTerm } from "../factories";
import { truncateAll } from "./db";

vi.mock("@/shared/adapters/native-push", async (load) => ({
  ...(await load<typeof import("@/shared/adapters/native-push")>()),
  sendSportPush: vi.fn(),
}));
const transport = vi.mocked(sendSportPush);
const board = { home: 2, away: 1, period: "Segundo tiempo", homeSets: null, awaySets: null };

async function fixture() {
  const personId = await seedMember("seguidor@example.org");
  await seedConsent(personId);
  const issued = await createSession(getDb(), {
    personId,
    remember: true,
    userAgent: null,
    ip: null,
  });
  const actor = { personId, sessionId: issued.sessionId, ip: null };
  const { id } = await seedOccasion(await seedTerm(), {
    category: "ATHLETIC_MATCH",
    startsAt: new Date(Date.now() - 3000),
  });
  const change = (
    action: "follow" | "unfollow" | "claim" | "start" | "score" | "finish",
    version: number,
  ) =>
    changeSportMatchAs(actor, {
      id,
      action,
      version,
      ...(["score", "finish"].includes(action) && { score: board }),
    });
  await change("follow", 0);
  await change("claim", 0);
  return { actor, id, change };
}
beforeEach(async () => {
  await truncateAll();
  transport.mockReset().mockResolvedValue({ ok: true, statusCode: 200 });
});
afterAll(closeDb);

it("ActivityKit pasa de un único inicio a actualizaciones, recupera un cambio perdido y termina", async () => {
  const { actor, id, change } = await fixture();
  const start = { matchId: id, kind: "ios-start" as const, token: "ac".repeat(32) };
  await registerSportSurface(actor, start);
  await deliverSportSurfaces(id, new Date());
  expect(transport).not.toHaveBeenCalled();
  await change("start", 1);
  await deliverSportSurfaces(id, new Date());
  const startCall = transport.mock.calls[0];
  expect(startCall?.[0].kind).toBe("ios-start");
  const key = startCall?.[0].registrationKey;
  expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
  await change("score", 2);
  await deliverSportSurfaces(id, new Date());
  expect(transport).toHaveBeenCalledTimes(1);
  const update = {
    matchId: id,
    kind: "ios-update" as const,
    token: "ab".repeat(32),
    registrationKey: key ?? "",
  };
  await expect(
    registerSportSurface(null, { ...update, registrationKey: "incorrecta" }),
  ).rejects.toThrow();
  await registerSportSurface(null, update);
  await registerSportSurface(actor, start);
  await deliverSportSurfaces(id, new Date());
  expect(transport.mock.calls.at(-1)?.slice(1, 4)).toMatchObject([id, { version: 3 }, "live"]);
  await change("finish", 3);
  transport.mockResolvedValueOnce({ ok: false, statusCode: 503, gone: false, error: "temporal" });
  await expect(deliverSportSurfaces(id, new Date())).rejects.toThrow();
  await deliverSportSurfaces(id, new Date());
  expect(transport.mock.calls.at(-1)?.[3]).toBe("final");
  await deliverSportSurfaces(id, new Date());
  expect(transport).toHaveBeenCalledTimes(4);
  expect(await getDb().select().from(sportSurfaceDevice)).toHaveLength(0);
});

it("un resultado posterior sin transmisión no genera un aviso Android; dejar de seguir retira su token", async () => {
  const { actor, id, change } = await fixture();
  await registerSportSurface(actor, {
    matchId: id,
    kind: "android",
    token: "sintetico:test-android",
  });
  await change("finish", 1);
  await deliverSportSurfaces(id, new Date());
  expect(transport).not.toHaveBeenCalled();
  await change("unfollow", 2);
  expect(await getDb().select().from(sportSurfaceDevice)).toHaveLength(0);
});
it("un token de Android solo recibe la revisión nueva mientras la sesión siga vigente", async () => {
  const { actor, id, change } = await fixture();
  await registerSportSurface(actor, {
    matchId: id,
    kind: "android",
    token: "sintetico:test-android",
  });
  await change("start", 1);
  await deliverSportSurfaces(id, new Date());
  await deliverSportSurfaces(id, new Date());
  expect(transport).toHaveBeenCalledTimes(1);
  await getDb()
    .update(session)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(session.id, actor.sessionId));
  await change("score", 2);
  await deliverSportSurfaces(id, new Date());
  expect(transport).toHaveBeenCalledTimes(1);
});

it("retiene un envío a una sesión revocada aunque su fecha de vencimiento aún sea futura", async () => {
  const { actor, id, change } = await fixture();
  await registerSportSurface(actor, {
    matchId: id,
    kind: "android",
    token: "sintetico:test-android",
  });
  await change("start", 1);
  await getDb()
    .update(person)
    .set({ sessionsRevokedAt: new Date() })
    .where(eq(person.id, actor.personId));
  await deliverSportSurfaces(id, new Date());
  expect(transport).not.toHaveBeenCalled();
});
