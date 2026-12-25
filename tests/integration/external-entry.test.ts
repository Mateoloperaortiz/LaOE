import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/v1/ediciones/[id]/inscripciones/route";
import { GET } from "@/app/api/v1/ediciones/[id]/route";
import { closeDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { getEnv } from "@/env";
import { getTicket, submitFormAs, ticketCounts } from "@/modules/forms";
import { checkInTicketAs } from "@/modules/forms/domain/tickets";
import { t } from "@/shared/copy";
import { seedEdition, seedEvent, seedMember } from "../factories";
import { openForm } from "../helpers/forms";
import { jsonRequest } from "../helpers/json-request";
import { truncateAll } from "./db";

// La entrada externa y la inscripción por la API (ADR-187): cada inscripción a una edición lleva su
// entrada; la puerta la lee una vez; y un frontend delgado inscribe por `POST /api/v1/…`.

beforeEach(truncateAll);
afterAll(() => closeDb());

const fields = [{ key: "colegio", label: "Colegio", type: "TEXT", required: true }];

async function editionWithForm(publicationStatus: "PUBLISHED" | "DRAFT" = "PUBLISHED") {
  const eventId = await seedEvent("dias-eafit", "Días EAFIT", { publicationStatus: "PUBLISHED" });
  const editionId = await seedEdition(eventId, "2026-2", "2026-2", {
    startsAt: new Date(Date.now() + 10 * 86_400_000),
    publicationStatus,
  });
  const { view } = await openForm("inscripcion-dias", {
    fields,
    consentRequired: false,
    actions: { createPerson: true, editionId },
  });
  return { editionId, view };
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

function readEdition(id: string) {
  return GET(new Request(`http://casa.test/api/v1/ediciones/${id}`), context(id));
}

const registrationUrl = (id: string) => `http://casa.test/api/v1/ediciones/${id}/inscripciones`;

function register(id: string, body: unknown) {
  return POST(jsonRequest(registrationUrl(id), body, { "x-real-ip": "10.0.0.7" }), context(id));
}

describe("la entrada externa", () => {
  it("quien se inscribe recibe su entrada y la puerta la lee una sola vez", async () => {
    const { editionId, view } = await editionWithForm();
    const result = await submitFormAs(null, view, {
      identity: { firstName: "Sara", lastName: "Visitante", email: "sara@example.com" },
      answers: { colegio: "Colegio de prueba" },
      consent: false,
      ip: null,
    });
    if (!result.ok || !result.ticket) throw new Error("sin entrada");
    expect(await getTicket(result.ticket)).toMatchObject({
      editionId,
      name: "Sara Visitante",
      checkedInAt: null,
    });

    const link = `${getEnv().APP_URL}/entrada/${result.ticket}`;
    expect(await checkInTicketAs(SYSTEM_ACTOR, editionId, link)).toEqual({
      ok: true,
      message: t("T-5028", { nombre: "Sara Visitante" }),
    });
    const second = await checkInTicketAs(SYSTEM_ACTOR, editionId, result.ticket);
    expect(second.ok).toBe(false);
    expect(second.message).toContain("Sara Visitante");
    expect(await checkInTicketAs(SYSTEM_ACTOR, "otra-edicion-0000", result.ticket)).toEqual({
      ok: false,
      message: t("T-5026"),
    });
    expect(await ticketCounts(editionId)).toEqual({ inside: 1, total: 1 });
    expect((await getTicket(result.ticket))?.checkedInAt).toBeInstanceOf(Date);
  });

  it("con el correo de otra persona, la entrada muestra lo que se escribió y no su nombre", async () => {
    const { editionId, view } = await editionWithForm();
    await seedMember("ana.oculta@example.com", { firstName: "Ana", lastName: "Oculta" });
    const result = await submitFormAs(null, view, {
      identity: { firstName: "Alguien", lastName: "Más", email: "ana.oculta@example.com" },
      answers: { colegio: "Colegio de prueba" },
      consent: false,
      ip: null,
    });
    if (!result.ok || !result.ticket) throw new Error("sin entrada");
    expect((await getTicket(result.ticket))?.name).toBe("Alguien Más");
    // La puerta la opera alguien con sesión: ahí sí sale quién es para la casa.
    expect(await checkInTicketAs(SYSTEM_ACTOR, editionId, result.ticket)).toEqual({
      ok: true,
      message: t("T-5028", { nombre: "Ana Oculta" }),
    });
  });

  it("en un formulario de miembros, la entrada lleva el nombre de quien tiene la sesión", async () => {
    const { editionId } = await editionWithForm();
    const personId = await seedMember("beto.miembro@example.com", {
      firstName: "Beto",
      lastName: "Miembro",
    });
    const { view } = await openForm("inscripcion-miembros", {
      audience: "MEMBERS",
      fields,
      consentRequired: false,
      actions: { editionId },
    });
    const result = await submitFormAs(
      { personId, firstName: "Beto", email: "beto.miembro@example.com" },
      view,
      { answers: { colegio: "Colegio de prueba" }, consent: false, ip: null },
    );
    if (!result.ok || !result.ticket) throw new Error("sin entrada");
    expect((await getTicket(result.ticket))?.name).toBe("Beto Miembro");
  });
});

describe("la API de ediciones", () => {
  it("lee la edición con sus campos e inscribe con el mismo formulario, una vez por correo", async () => {
    const { editionId } = await editionWithForm();
    const reading = await readEdition(editionId);
    expect(reading.status).toBe(200);
    const edition = await reading.json();
    expect(edition).toMatchObject({
      version: 1,
      edition: { id: editionId, event: "Días EAFIT", name: "2026-2" },
      registration: {
        consentRequired: false,
        fields: [expect.objectContaining({ key: "colegio" })],
      },
    });

    const data = {
      firstName: "Tomás",
      lastName: "Afuera",
      email: "tomas@example.com",
      answers: { colegio: "Colegio de prueba" },
    };
    const created = await register(editionId, data);
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body).toMatchObject({ version: 1, registered: true });
    expect(body.ticketUrl).toMatch(/\/entrada\/[A-Za-z0-9_-]{24}$/);

    expect((await register(editionId, data)).status).toBe(409);
    const withoutSchool = await register(editionId, {
      ...data,
      email: "otra@example.com",
      answers: {},
    });
    expect(withoutSchool.status).toBe(422);
    expect((await withoutSchool.json()).fields).toHaveProperty("colegio");
    const garbage = await POST(
      new Request(registrationUrl(editionId), { method: "POST", body: "no es json" }),
      context(editionId),
    );
    expect(garbage.status).toBe(400);
  });

  it("una edición en borrador no existe para la API", async () => {
    const { editionId } = await editionWithForm("DRAFT");
    const reading = await readEdition(editionId);
    expect(reading.status).toBe(404);
    const writeResponse = await register(editionId, {});
    expect(writeResponse.status).toBe(404);
  });
});
