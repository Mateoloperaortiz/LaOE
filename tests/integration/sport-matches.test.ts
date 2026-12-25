import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/mobile/sports/route";
import { GET as widgetFeed, POST as widgetGrant } from "@/app/api/mobile/sports/widget/route";
import { closeDb, getDb } from "@/db/client";
import { resolveActor, signOut } from "@/modules/identity";
import { createSession } from "@/modules/identity/domain/session";
import {
  cancelOccasionAs,
  createOccasionAs,
  getSportMatchDelivery,
  occasionInputSchema,
  openOccasionAs,
} from "@/modules/participation";
import { updateOccasionAs } from "@/modules/participation/domain/commands";
import { occasion, sportMatchFollower } from "@/modules/participation/schema";
import { outbox } from "@/modules/system/schema";
import { utcToBogotaInput } from "@/shared/lib/dates";
import type { SportMatch, SportScore } from "@/shared/sport-match";
import {
  seedCommittee,
  seedConsent,
  seedMember,
  seedMembership,
  seedOccasion,
  seedPerson,
  seedTerm,
} from "../factories";
import { truncateAll } from "./db";

const auth = vi.hoisted(() => ({ member: "", sessionId: "" }));
vi.mock("@/modules/identity", async (original) => ({
  ...(await original<typeof import("@/modules/identity")>()),
  getActor: async () =>
    auth.member ? { personId: auth.member, access: "MEMBER", sessionId: auth.sessionId } : null,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const url = "http://localhost/api/mobile/sports";
const score: SportScore = { home: 21, away: 15, period: "Set 3", homeSets: 2, awaySets: 1 };
function post(id: string, action: string, version: number, value?: SportScore) {
  return POST(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, action, version, score: value }),
    }),
  );
}
async function visible(id: string) {
  const response = await GET(new Request(`${url}?id=${id}`));
  expect(response.status).toBe(200);
  return (await response.json()).match as SportMatch;
}
async function joined(email: string) {
  const id = await seedMember(email);
  await seedConsent(id);
  return id;
}
describe("partidos de los equipos de la OE", () => {
  beforeEach(async () => {
    auth.member = "";
    await truncateAll();
  });
  afterAll(closeDb);

  it("solo un voluntario ocupa el turno, el inicio es explícito y una copia atrasada no pisa una corrección", async () => {
    const alice = await joined("voluntaria1@example.org");
    const bob = await joined("voluntario2@example.org");
    const { id } = await seedOccasion(await seedTerm(), {
      category: "ATHLETIC_MATCH",
      startsAt: new Date(Date.now() - 5_000),
    });
    await getDb()
      .update(occasion)
      .set({ sport: "Voleibol", opponent: "Rival de prueba", scoreMode: "sets" })
      .where(eq(occasion.id, id));
    auth.member = alice;
    const first = await visible(id);
    expect(first).toMatchObject({
      status: "scheduled",
      score: null,
      claimed: false,
      following: false,
      canReport: true,
      scoreMode: "sets",
    });
    const competing = await Promise.all([post(id, "claim", 0), post(id, "claim", 0)]);
    expect(competing.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await visible(id)).status).toBe("scheduled");
    auth.member = bob;
    expect((await post(id, "start", 1)).status).toBe(403);
    expect((await post(id, "follow", 0)).status).toBe(200);
    expect((await post(id, "follow", 0)).status).toBe(200);
    expect(await getDb().select().from(sportMatchFollower)).toHaveLength(1);
    auth.member = alice;
    expect((await post(id, "start", 1)).status).toBe(200);
    expect((await post(id, "score", 2, { ...score, awaySets: null })).status).toBe(422);
    expect((await post(id, "score", 2, score)).status).toBe(200);
    expect((await post(id, "score", 2, { ...score, home: 10 })).status).toBe(409);
    expect((await post(id, "finish", 3, score)).status).toBe(200);
    expect(await visible(id)).toMatchObject({ version: 4, status: "final", score });
    expect((await post(id, "start", 4)).status).toBe(409);
    const delivery = await getSportMatchDelivery(id);
    expect(delivery.followerIds).toEqual([bob]);
    expect(delivery.match).toMatchObject({ status: "final", score, mine: false, following: false });
    expect(
      await getDb().select().from(outbox).where(eq(outbox.eventType, "sports.match-updated")),
    ).toHaveLength(3);
    auth.member = bob;
    expect((await post(id, "unfollow", 0)).status).toBe(200);
    expect((await getSportMatchDelivery(id)).followerIds).toEqual([]);
  });

  it("anota una sola vez, deshace el último punto confirmado y conserva quién reporta ante el público", async () => {
    const reporter = await seedMember("reportera.deportes@example.org", {
      firstName: "Sara",
      lastName: "Gómez",
    });
    await seedConsent(reporter);
    const viewer = await joined("publico.deportes@example.org");
    const { id } = await seedOccasion(await seedTerm(), {
      category: "ATHLETIC_MATCH",
      startsAt: new Date(Date.now() - 60_000),
    });
    await getDb().update(occasion).set({ scoreMode: "sets" }).where(eq(occasion.id, id));
    auth.member = reporter;
    expect(await visible(id)).toMatchObject({
      reporterName: null,
      scoreUpdatedAt: null,
      lastPointSide: null,
    });
    expect((await post(id, "claim", 0)).status).toBe(200);
    expect((await visible(id)).reporterName).toBe("Sara Gómez");
    expect((await post(id, "point-home", 1)).status).toBe(409);
    expect((await post(id, "start", 1)).status).toBe(200);
    const duplicates = await Promise.all([post(id, "point-home", 2), post(id, "point-home", 2)]);
    expect(duplicates.map((response) => response.status).sort()).toEqual([200, 409]);
    expect((await post(id, "point-away", 3)).status).toBe(200);
    const last = await visible(id);
    expect(last).toMatchObject({
      lastPointSide: "away",
      score: { home: 1, away: 1, homeSets: 0, awaySets: 0 },
    });
    expect(last.scoreUpdatedAt).toEqual(expect.any(String));
    auth.member = viewer;
    expect((await post(id, "undo-point", 4)).status).toBe(403);
    expect((await post(id, "follow", 0)).status).toBe(200);
    expect(await visible(id)).toMatchObject({
      reporterName: "Sara Gómez",
      scoreUpdatedAt: last.scoreUpdatedAt,
      lastPointSide: null,
    });
    expect((await getSportMatchDelivery(id)).match).not.toHaveProperty("reporterName");

    auth.member = reporter;
    expect((await post(id, "undo-point", 3)).status).toBe(409);
    const undo = await post(id, "undo-point", 4);
    expect((await undo.json()).match).toMatchObject({
      lastPointSide: null,
      score: { home: 1, away: 0, homeSets: 0, awaySets: 0 },
    });
    expect((await post(id, "undo-point", 5)).status).toBe(409);
    expect((await post(id, "point-home", 5)).status).toBe(200);
    const nextSet = { ...score, home: 0, away: 0, period: "Set 2", homeSets: 1, awaySets: 0 };
    expect((await post(id, "score", 6, nextSet)).status).toBe(200);
    expect((await post(id, "undo-point", 6)).status).toBe(409);
    expect((await post(id, "undo-point", 7)).status).toBe(409);
    expect(await visible(id)).toMatchObject({ lastPointSide: null, score: nextSet });
    expect((await post(id, "score", 7, { ...nextSet, home: 999 })).status).toBe(200);
    expect((await post(id, "point-home", 8)).status).toBe(422);
    expect((await post(id, "finish", 8, nextSet)).status).toBe(200);
    expect((await post(id, "point-away", 9)).status).toBe(409);
  });

  it("un partido conserva el título sin transmitir, y permite informar el resultado después", async () => {
    auth.member = await joined("partido.tardio@example.org");
    const term = await seedTerm();
    const { id } = await seedOccasion(term, {
      status: "CLOSED",
      category: "ATHLETIC_MATCH",
      startsAt: new Date(Date.now() - 60000),
    });
    const scheduled = await seedOccasion(term, {
      category: "ATHLETIC_MATCH",
      startsAt: new Date(Date.now() + 86400000),
    });
    expect(await visible(id)).toMatchObject({
      status: "scheduled",
      sport: null,
      opponent: null,
      score: null,
    });
    expect((await post(scheduled.id, "claim", 0)).status).toBe(200);
    expect((await post(scheduled.id, "start", 1)).status).toBe(422);
    expect((await post(scheduled.id, "release", 1)).status).toBe(200);
    expect((await post(id, "claim", 0)).status).toBe(200);
    const goals = { ...score, homeSets: null, awaySets: null };
    expect((await post(id, "finish", 1, goals)).status).toBe(200);
    expect(await visible(id)).toMatchObject({ status: "final", score: goals });
  });

  it("publica la programación desde Ocasiones, congela el tipo de marcador en vivo y retira una cancelación", async () => {
    auth.member = await joined("programacion.deportes@example.org");
    const actor = { personId: auth.member, ip: null };
    const input = occasionInputSchema.parse({
      category: "ATHLETIC_MATCH",
      title: "Partido de prueba",
      sport: "Baloncesto",
      opponent: "Rival de prueba",
      location: "Cancha 1",
      startsAt: utcToBogotaInput(new Date(Date.now() - 60000)),
      scoreMode: "points",
    });
    const { id } = await createOccasionAs(actor, input);
    expect((await GET(new Request(`${url}?id=${id}`))).status).toBe(404);
    await openOccasionAs(actor, id, { isAdmin: true });
    expect(await visible(id)).toMatchObject({
      sport: "Baloncesto",
      opponent: "Rival de prueba",
      scoreMode: "points",
      version: 0,
    });
    const changed = { ...input, location: "Cancha 2" };
    await updateOccasionAs(actor, id, changed);
    expect(await visible(id)).toMatchObject({ location: "Cancha 2", version: 1 });
    expect((await post(id, "follow", 1)).status).toBe(200);
    expect((await post(id, "claim", 1)).status).toBe(200);
    expect((await post(id, "start", 2)).status).toBe(200);
    await expect(updateOccasionAs(actor, id, { ...changed, scoreMode: "sets" })).rejects.toThrow();
    expect((await visible(id)).scoreMode).toBe("points");
    await cancelOccasionAs(actor, id, "El encuentro se canceló en esta prueba.");
    expect((await GET(new Request(`${url}?id=${id}`))).status).toBe(404);
    expect(await getSportMatchDelivery(id)).toEqual({ match: null, followerIds: [auth.member] });
    const events = await getDb()
      .select({ payload: outbox.payload })
      .from(outbox)
      .where(eq(outbox.eventType, "sports.match-updated"));
    expect(events.map((e) => e.payload)).toContainEqual({ matchId: id, version: 4 });
  });

  it("la agenda refleja la fecha y la categoría que se publicaron tras editar el borrador", async () => {
    auth.member = await joined("agenda.deportes@example.org");
    const actor = { personId: auth.member, ip: null };
    const input = occasionInputSchema.parse({
      category: "ATHLETIC_MATCH",
      title: "Encuentro de prueba",
      sport: "Tenis",
      opponent: "Equipo de prueba",
      scoreMode: "sets",
      startsAt: utcToBogotaInput(new Date(Date.now() + 3600000)),
    });
    const rescheduled = { ...input, startsAt: new Date(input.startsAt.getTime() + 3600000) };
    const { id } = await createOccasionAs(actor, input);
    await updateOccasionAs(actor, id, rescheduled);
    await openOccasionAs(actor, id, { isAdmin: true });
    expect(await visible(id)).toMatchObject({
      score: null,
      status: "scheduled",
      startsAt: rescheduled.startsAt.toISOString(),
    });
    // Los cambios de fecha/categoría tras abrir siguen las reglas de asistencia (ADR-035).
    await expect(updateOccasionAs(actor, id, input)).rejects.toThrow();
    await expect(
      updateOccasionAs(actor, id, { ...rescheduled, category: "SOCIAL" }),
    ).rejects.toThrow();
    const other = await createOccasionAs(actor, input);
    await updateOccasionAs(actor, other.id, { ...input, category: "SOCIAL" });
    await openOccasionAs(actor, other.id, { isAdmin: true });
    expect((await GET(new Request(`${url}?id=${other.id}`))).status).toBe(404);
    const [ordinary] = await getDb().select().from(occasion).where(eq(occasion.id, other.id));
    expect(ordinary).toMatchObject({
      publicId: other.publicId,
      title: input.title,
      category: "SOCIAL",
      sport: null,
      opponent: null,
    });
  });

  it("entrega al widget sólo encuentros futuros y revoca su credencial al cerrar la sesión", async () => {
    const personId = await joined("widget.deportes@example.org");
    const session = await createSession(getDb(), {
      personId,
      remember: true,
      ip: null,
      userAgent: null,
    });
    auth.member = personId;
    auth.sessionId = session.sessionId;
    const term = await seedTerm();
    const startsAt = new Date(Date.now() + 86400000);
    const next = await seedOccasion(term, {
      title: "Partido sintético",
      location: "Cancha de prueba",
      startsAt,
      category: "ATHLETIC_MATCH",
    });
    await seedOccasion(term, {
      category: "ATHLETIC_MATCH",
      startsAt: new Date(Date.now() - 60_000),
    });
    await seedOccasion(term, { category: "ATHLETIC_MATCH", startsAt, status: "DRAFT" });
    const grant = await widgetGrant(
      new Request(`${url}/widget`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(grant.status).toBe(200);
    const { token } = await grant.json();
    expect(await resolveActor(token)).toBeNull();
    const feed = (value: string) =>
      widgetFeed(new Request(`${url}/widget`, { headers: { authorization: `Bearer ${value}` } }));
    expect((await feed(session.token)).status).toBe(401);
    expect((await feed(`${token}x`)).status).toBe(401);
    expect(await (await feed(token)).json()).toEqual({
      fixtures: [
        {
          id: next.id,
          title: "Partido sintético",
          detail: "Cancha de prueba",
          startsAt: Math.floor(+startsAt / 1000),
        },
      ],
    });
    await signOut(session.token, { pushEndpoint: null, ip: null });
    expect((await feed(token)).status).toBe(401);
  });

  it("protege el calendario privado y exige una membresía habilitada para llevar el marcador", async () => {
    expect((await GET(new Request(url))).status).toBe(401);
    const member = await joined("consulta.deportes@example.org");
    const term = await seedTerm();
    const match = await seedOccasion(term, { category: "ATHLETIC_MATCH" });
    const hidden = await Promise.all([
      seedOccasion(term, { category: "ATHLETIC_MATCH", status: "DRAFT" }),
      seedOccasion(term, { category: "ATHLETIC_MATCH", status: "CANCELLED" }),
      seedOccasion(term, {
        category: "ATHLETIC_MATCH",
        committeeId: await seedCommittee("deportes"),
      }),
      seedOccasion(term),
    ]);
    auth.member = member;
    for (const { id } of hidden) {
      expect((await GET(new Request(`${url}?id=${id}`))).status).toBe(404);
      expect((await post(id, "claim", 0)).status).toBe(404);
    }
    const response = await GET(new Request(url));
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await response.json()).matches.map((m: SportMatch) => m.id)).toEqual([match.id]);
    const onLeave = await seedPerson("licencia.deportes@example.org");
    await seedMembership(onLeave, term, "ON_LEAVE");
    await seedConsent(onLeave);
    auth.member = onLeave;
    expect((await visible(match.id)).canReport).toBe(false);
    expect((await post(match.id, "claim", 0)).status).toBe(403);
    expect((await post(match.id, "follow", 0)).status).toBe(200);
  });
});
