import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { boardCalendarChanged, boardCalendarPush } from "@/domain-events/people";
import { getEnv } from "@/env";
import {
  boardCalendarStatus,
  cancelBoardEventAs,
  createBoardEventAs,
  listBoardEventsBetween,
  updateBoardEventAs,
} from "@/modules/people";
import { pullBoardCalendar, pushBoardEvent } from "@/modules/people/domain/board-calendar";
import { boardCalendarEvent } from "@/modules/people/schema";
import type { GoogleCalendarEvent } from "@/shared/adapters/google-calendar";
import { setGoogleCalendarTransport } from "@/shared/adapters/google-calendar";
import { tList } from "@/shared/copy";
import { seedAppointment, seedMember, seedTerm } from "../factories";
import { outboxRows } from "../helpers/records";
import { truncateAll } from "./db";

// El calendario de la junta (ADR-197): agenda quien tiene un cargo de la junta, por su área o por
// la junta en pleno; lo edita quien lo agregó o quien decide por su área; lo de la casa se escribe
// en Google y lo de Google llega a la casa; cada evento gana donde nació.

const rejection = (index: number) => tList("T-5120")[index] ?? "";

/** Un Google Calendar en memoria: guarda los eventos y responde como la API. */
class FakeCalendar {
  events = new Map<string, GoogleCalendarEvent>();
  calls: string[] = [];
  private next = 1;
  transport = async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? "GET";
    this.calls.push(`${method} ${url.split("?")[0]}`);
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return Response.json({ access_token: "token-sintetico", expires_in: 3600 });
    }
    const path = new URL(url).pathname;
    const id = decodeURIComponent(path.split("/events/")[1] ?? "");
    const stamp = new Date().toISOString();
    if (method === "POST") {
      const body = JSON.parse(String(init.body)) as GoogleCalendarEvent;
      const created = {
        ...body,
        id: `g${this.next++}`,
        updated: stamp,
        htmlLink: "https://calendar.google.com/e",
      };
      this.events.set(created.id, created);
      return Response.json(created);
    }
    if (method === "PATCH") {
      const current = this.events.get(id);
      if (!current) return new Response(null, { status: 404 });
      const updated = { ...current, ...(JSON.parse(String(init.body)) as object), updated: stamp };
      this.events.set(id, updated);
      return Response.json(updated);
    }
    if (method === "DELETE") {
      const current = this.events.get(id);
      if (!current) return new Response(null, { status: 410 });
      this.events.set(id, { ...current, status: "cancelled", updated: stamp });
      return new Response(null, { status: 204 });
    }
    return Response.json({ items: [...this.events.values()] });
  };
  /** Lo que alguien hace directamente en Google Calendar. */
  put(event: GoogleCalendarEvent) {
    this.events.set(event.id, { ...event, updated: new Date().toISOString() });
  }
  /** Lo que alguien le cambia allá a un evento que ya está. */
  change(id: string, changes: Partial<GoogleCalendarEvent>) {
    const event = this.events.get(id);
    if (!event) throw new Error(`Google Calendar no tiene el evento ${id}`);
    this.put({ ...event, ...changes });
  }
}

const week = {
  title: "Reunión de junta",
  area: "BOARD" as const,
  startsAt: "2099-03-02T18:00",
  endsAt: "2099-03-02T20:00",
  location: "Bloque 29",
  description: "Orden del día por compartir",
};

async function setup() {
  const termId = await seedTerm();
  const presidentId = await seedMember("presidencia.calendario@eafit.edu.co");
  await seedAppointment(presidentId, termId, "PRESIDENT");
  const ghId = await seedMember("gh.calendario@eafit.edu.co");
  await seedAppointment(ghId, termId, "VP_GH");
  const memberId = await seedMember("miembro.calendario@eafit.edu.co");
  return {
    president: { personId: presidentId, ip: null },
    gh: { personId: ghId, ip: null },
    member: { personId: memberId, ip: null },
  };
}

async function rowOf(id: string) {
  const [row] = await getDb()
    .select()
    .from(boardCalendarEvent)
    .where(eq(boardCalendarEvent.id, id));
  return row;
}

async function byGoogleId(googleEventId: string) {
  const [row] = await getDb()
    .select()
    .from(boardCalendarEvent)
    .where(eq(boardCalendarEvent.googleEventId, googleEventId));
  return row;
}

/** Las reuniones que nombran los eventos de ese tipo que hay en el outbox. */
async function queuedEventIds(type: string): Promise<string[]> {
  return (await outboxRows(type)).map((row) => (row.payload as { eventId: string }).eventId);
}

describe("agendar en el calendario de la junta", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("agenda quien tiene un cargo, por su área o por la junta en pleno, y pide escribirlo en Google", async () => {
    const f = await setup();

    await expect(createBoardEventAs(f.member, week)).rejects.toThrow(rejection(0));
    await expect(createBoardEventAs(f.gh, { ...week, area: "VP_FINANCE" })).rejects.toThrow(
      rejection(1),
    );
    await expect(createBoardEventAs(f.gh, { ...week, endsAt: "2099-03-02T17:00" })).rejects.toThrow(
      rejection(4),
    );

    const { id } = await createBoardEventAs(f.gh, {
      ...week,
      area: "VP_GH",
      title: "Cierre de GH",
    });
    expect(await rowOf(id)).toMatchObject({
      area: "VP_GH",
      origin: "CASA",
      createdById: f.gh.personId,
    });
    expect(await queuedEventIds(boardCalendarPush.type)).toEqual([id]);
  });

  it("lo edita quien lo agregó o quien decide por su área, y quitarlo no lo borra de la casa", async () => {
    const f = await setup();
    const { id } = await createBoardEventAs(f.gh, { ...week, area: "VP_GH" });

    await expect(updateBoardEventAs(f.member, id, { ...week, area: "VP_GH" })).rejects.toThrow(
      rejection(3),
    );
    // La Presidencia no decide por una VP que está: no edita lo de GH.
    await expect(updateBoardEventAs(f.president, id, { ...week, area: "VP_GH" })).rejects.toThrow(
      rejection(3),
    );

    await updateBoardEventAs(f.gh, id, {
      ...week,
      area: "VP_GH",
      title: "Cierre de GH, nueva hora",
    });
    expect((await rowOf(id))?.title).toBe("Cierre de GH, nueva hora");

    await cancelBoardEventAs(f.gh, id);
    expect((await rowOf(id))?.cancelledAt).toBeInstanceOf(Date);
    expect(
      await listBoardEventsBetween(
        new Date("2099-03-01T00:00:00Z"),
        new Date("2099-03-04T00:00:00Z"),
      ),
    ).toEqual([]);
  });
});

describe("la sincronización con Google Calendar", () => {
  let google: FakeCalendar;
  beforeEach(async () => {
    getEnv().GOOGLE_CALENDAR_JUNTA_ID = "junta-sintetica@group.calendar.google.com";
    google = new FakeCalendar();
    setGoogleCalendarTransport(google.transport);
    await truncateAll();
  });
  afterEach(() => {
    delete getEnv().GOOGLE_CALENDAR_JUNTA_ID;
    setGoogleCalendarTransport(null);
  });
  afterAll(() => closeDb());

  it("sin el calendario configurado no llama a Google", async () => {
    const f = await setup();
    delete getEnv().GOOGLE_CALENDAR_JUNTA_ID;
    const { id } = await createBoardEventAs(f.president, week);

    await pushBoardEvent(id);
    expect(await pullBoardCalendar()).toEqual({ read: 0, queued: 0 });
    expect(google.calls).toEqual([]);
  });

  it("lo de la casa se escribe allá con su marca, se actualiza y se borra", async () => {
    const f = await setup();
    const { id } = await createBoardEventAs(f.president, week);

    await pushBoardEvent(id);
    const row = await rowOf(id);
    expect(row).toMatchObject({ googleEventId: "g1", syncError: "" });
    expect(google.events.get("g1")).toMatchObject({
      summary: "Reunión de junta",
      location: "Bloque 29",
      start: { dateTime: "2099-03-02T23:00:00.000Z", timeZone: "America/Bogota" },
      extendedProperties: { private: { casaId: id } },
    });

    await updateBoardEventAs(f.president, id, {
      ...week,
      title: "Reunión de junta extraordinaria",
    });
    await pushBoardEvent(id);
    expect(google.events.get("g1")?.summary).toBe("Reunión de junta extraordinaria");

    await cancelBoardEventAs(f.president, id);
    await pushBoardEvent(id);
    expect(google.events.get("g1")?.status).toBe("cancelled");
  });

  it("lo que nace en Google llega a la casa, cambia y se quita, y no se edita aquí", async () => {
    const f = await setup();
    google.put({
      id: "externo1",
      status: "confirmed",
      summary: "Visita de Desarrollo Estudiantil",
      start: { dateTime: "2099-03-03T14:00:00-05:00" },
      end: { dateTime: "2099-03-03T15:00:00-05:00" },
      htmlLink: "https://calendar.google.com/externo1",
    });

    expect(await pullBoardCalendar()).toEqual({ read: 1, queued: 0 });
    const arrived = await byGoogleId("externo1");
    expect(arrived).toMatchObject({
      origin: "GOOGLE",
      area: "BOARD",
      title: "Visita de Desarrollo Estudiantil",
      startsAt: new Date("2099-03-03T19:00:00Z"),
    });
    await expect(updateBoardEventAs(f.president, arrived?.id ?? "", week)).rejects.toThrow(
      rejection(2),
    );

    google.change("externo1", { summary: "Visita aplazada" });
    await pullBoardCalendar();
    expect((await rowOf(arrived?.id ?? ""))?.title).toBe("Visita aplazada");

    google.change("externo1", { status: "cancelled" });
    await pullBoardCalendar();
    expect((await rowOf(arrived?.id ?? ""))?.cancelledAt).toBeInstanceOf(Date);
  });

  it("lo que nació en la casa y cambiaron o borraron en Google se vuelve a escribir como está aquí", async () => {
    const f = await setup();
    const { id } = await createBoardEventAs(f.president, week);
    await pushBoardEvent(id);
    const before = (await queuedEventIds(boardCalendarPush.type)).length;

    // Sin cambios allá, leer no vuelve a escribir.
    expect((await pullBoardCalendar()).queued).toBe(0);

    google.change("g1", { summary: "Cambiado en Google" });
    expect((await pullBoardCalendar()).queued).toBe(1);
    expect((await queuedEventIds(boardCalendarPush.type)).length).toBe(before + 1);
    await pushBoardEvent(id);
    expect(google.events.get("g1")?.summary).toBe("Reunión de junta");

    google.change("g1", { status: "cancelled" });
    expect((await pullBoardCalendar()).queued).toBe(1);
    await pushBoardEvent(id);
    // Se crea otra vez, con otro identificador de Google.
    expect((await rowOf(id))?.googleEventId).toBe("g2");
    expect(google.events.get("g2")?.status).toBe("confirmed");
  });

  it("si Google falla, deja el error en la fila y relanza para que el outbox reintente", async () => {
    const f = await setup();
    const { id } = await createBoardEventAs(f.president, week);
    setGoogleCalendarTransport(async (url) =>
      url.includes("oauth2")
        ? Response.json({ access_token: "token-sintetico", expires_in: 3600 })
        : new Response(null, { status: 500 }),
    );

    await expect(pushBoardEvent(id)).rejects.toThrow();
    expect(await rowOf(id)).toMatchObject({ googleEventId: null, syncError: "REJECTED 500" });
  });

  it("si Google responde 410 por marcador vencido, rehace la lectura completa, guarda marcador nuevo y conserva board-calendar.changed", async () => {
    const t0 = new Date("2099-02-01T12:00:00Z");
    const t1 = new Date("2099-03-01T12:00:00Z");
    const t2 = new Date("2099-03-01T12:05:00Z");

    google.put({
      id: "ext-pasada",
      status: "confirmed",
      summary: "Reunión histórica fuera de ventana",
      start: { dateTime: "2099-01-10T14:00:00-05:00" },
      end: { dateTime: "2099-01-10T15:00:00-05:00" },
    });
    google.put({
      id: "ext-movida",
      status: "confirmed",
      summary: "Reunión que cambia de hora",
      start: { dateTime: "2099-03-03T14:00:00-05:00" },
      end: { dateTime: "2099-03-03T15:00:00-05:00" },
    });
    google.put({
      id: "ext-cancelada",
      status: "confirmed",
      summary: "Reunión que se cancela",
      start: { dateTime: "2099-03-04T14:00:00-05:00" },
      end: { dateTime: "2099-03-04T15:00:00-05:00" },
    });
    google.put({
      id: "ext-purgada",
      status: "confirmed",
      summary: "Reunión borrada y purgada en Google",
      start: { dateTime: "2099-03-05T14:00:00-05:00" },
      end: { dateTime: "2099-03-05T15:00:00-05:00" },
    });

    expect(await pullBoardCalendar(t0)).toEqual({ read: 4, queued: 0 });
    expect(await boardCalendarStatus()).toMatchObject({ lastPulledAt: t0, lastError: "" });

    const pastRow = await byGoogleId("ext-pasada");
    const movedRow = await byGoogleId("ext-movida");
    const cancelledRow = await byGoogleId("ext-cancelada");
    const purgedRow = await byGoogleId("ext-purgada");
    expect(pastRow && movedRow && cancelledRow && purgedRow).toBeTruthy();

    // Durante la pausa larga: una cambia de hora, una queda cancelada, una desaparece y nace una nueva.
    google.change("ext-movida", {
      start: { dateTime: "2099-03-03T16:00:00-05:00" },
      end: { dateTime: "2099-03-03T17:00:00-05:00" },
    });
    google.change("ext-cancelada", { status: "cancelled" });
    google.events.delete("ext-purgada");
    google.events.delete("ext-pasada");
    google.put({
      id: "ext-nueva",
      status: "confirmed",
      summary: "Reunión nueva tras la pausa",
      start: { dateTime: "2099-03-06T14:00:00-05:00" },
      end: { dateTime: "2099-03-06T15:00:00-05:00" },
    });

    // Doble de Google: rechaza con 410 cualquier `updatedMin` anterior al 2099-02-15.
    const listQueries: Array<{ updatedMin: string | null; status: number }> = [];
    const expiredBefore = new Date("2099-02-15T00:00:00Z").getTime();
    setGoogleCalendarTransport(async (url, init) => {
      if (
        !url.startsWith("https://oauth2.googleapis.com/token") &&
        (init.method ?? "GET") === "GET"
      ) {
        const updatedMin = new URL(url).searchParams.get("updatedMin");
        if (updatedMin && new Date(updatedMin).getTime() < expiredBefore) {
          listQueries.push({ updatedMin, status: 410 });
          return new Response(null, { status: 410 });
        }
        listQueries.push({ updatedMin, status: 200 });
      }
      return google.transport(url, init);
    });

    expect(await pullBoardCalendar(t1)).toEqual({ read: 3, queued: 0 });
    expect(listQueries).toEqual([
      { updatedMin: new Date(t0.getTime() - 2 * 60 * 1000).toISOString(), status: 410 },
      { updatedMin: null, status: 200 },
    ]);
    expect(await boardCalendarStatus()).toMatchObject({ lastPulledAt: t1, lastError: "" });

    // La histórica tampoco está ya en Google, pero queda fuera de la ventana leída: no se cancela.
    expect((await byGoogleId("ext-movida"))?.startsAt).toEqual(new Date("2099-03-03T21:00:00Z"));
    expect((await byGoogleId("ext-cancelada"))?.cancelledAt).toBeInstanceOf(Date);
    expect((await byGoogleId("ext-purgada"))?.cancelledAt).toBeInstanceOf(Date);
    expect((await byGoogleId("ext-pasada"))?.cancelledAt).toBeNull();
    expect((await byGoogleId("ext-nueva"))?.title).toBe("Reunión nueva tras la pausa");

    // Ni la histórica ni la nueva emiten `board-calendar.changed`.
    const emitted = await queuedEventIds(boardCalendarChanged.type);
    expect(emitted.sort()).toEqual([movedRow?.id, cancelledRow?.id, purgedRow?.id].sort());

    expect(await pullBoardCalendar(t2)).toEqual({ read: 3, queued: 0 });
    expect(listQueries.at(-1)).toEqual({
      updatedMin: new Date(t1.getTime() - 2 * 60 * 1000).toISOString(),
      status: 200,
    });
    expect(await boardCalendarStatus()).toMatchObject({ lastPulledAt: t2, lastError: "" });
  });

  it("si la lectura completa tras un 410 falla, limpia el marcador vencido y no entra en bucle ante 410 sin marcador", async () => {
    const t0 = new Date("2099-02-01T12:00:00Z");
    const t1 = new Date("2099-03-01T12:00:00Z");
    const t2 = new Date("2099-03-01T12:05:00Z");

    await pullBoardCalendar(t0);
    expect(await boardCalendarStatus()).toMatchObject({ lastPulledAt: t0, lastError: "" });

    // Un 410 por el marcador viejo, un 503 pasajero en la lectura completa y después normal.
    const seen: Array<{ updatedMin: string | null; status: number }> = [];
    setGoogleCalendarTransport(async (url, init) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return Response.json({ access_token: "token-sintetico", expires_in: 3600 });
      }
      const updatedMin = new URL(url).searchParams.get("updatedMin");
      const status = [410, 503][seen.length] ?? 200;
      seen.push({ updatedMin, status });
      return status === 200 ? google.transport(url, init) : new Response(null, { status });
    });

    await expect(pullBoardCalendar(t1)).rejects.toThrow("Google Calendar rechazó la lectura");
    expect(await boardCalendarStatus()).toMatchObject({
      lastPulledAt: null,
      lastError: "REJECTED 503",
    });

    // Como el marcador vencido quedó limpio, el siguiente turno va directo a lectura completa y se recupera.
    expect(await pullBoardCalendar(t2)).toEqual({ read: 0, queued: 0 });
    expect(seen).toEqual([
      { updatedMin: new Date(t0.getTime() - 2 * 60 * 1000).toISOString(), status: 410 },
      { updatedMin: null, status: 503 },
      { updatedMin: null, status: 200 },
    ]);
    expect(await boardCalendarStatus()).toMatchObject({ lastPulledAt: t2, lastError: "" });

    // Si Google responde 410 incluso sin marcador, no reintenta en bucle.
    await truncateAll();
    let callsWithoutMarker = 0;
    setGoogleCalendarTransport(async (url) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return Response.json({ access_token: "token-sintetico", expires_in: 3600 });
      }
      callsWithoutMarker += 1;
      return new Response(null, { status: 410 });
    });
    await expect(pullBoardCalendar(t2)).rejects.toThrow("Google Calendar rechazó la lectura");
    expect(callsWithoutMarker).toBe(1);
    expect(await boardCalendarStatus()).toMatchObject({
      lastPulledAt: null,
      lastError: "REJECTED 410",
    });
  });
});
