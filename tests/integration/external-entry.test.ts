import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/v1/ediciones/[id]/inscripciones/route";
import { GET } from "@/app/api/v1/ediciones/[id]/route";
import { closeDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { getEnv } from "@/env";
import { getTicket, submitFormAs, ticketCounts } from "@/modules/forms";
import { checkInTicketAs } from "@/modules/forms/domain/tickets";
import { t } from "@/shared/copy";
import { seedEdition, seedEvent } from "../factories";
import { openForm } from "../helpers/forms";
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

function postRegistration(id: string, init: RequestInit) {
  return POST(
    new Request(`http://casa.test/api/v1/ediciones/${id}/inscripciones`, {
      method: "POST",
      ...init,
    }),
    context(id),
  );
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

    const register = (body: unknown) =>
      postRegistration(editionId, {
        headers: { "content-type": "application/json", "x-real-ip": "10.0.0.7" },
        body: JSON.stringify(body),
      });
    const data = {
      firstName: "Tomás",
      lastName: "Afuera",
      email: "tomas@example.com",
      answers: { colegio: "Colegio de prueba" },
    };
    const created = await register(data);
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body).toMatchObject({ version: 1, registered: true });
    expect(body.ticketUrl).toMatch(/\/entrada\/[A-Za-z0-9_-]{24}$/);

    expect((await register(data)).status).toBe(409);
    const withoutSchool = await register({ ...data, email: "otra@example.com", answers: {} });
    expect(withoutSchool.status).toBe(422);
    expect((await withoutSchool.json()).fields).toHaveProperty("colegio");
    const garbage = await postRegistration(editionId, { body: "no es json" });
    expect(garbage.status).toBe(400);
  });

  it("una edición en borrador no existe para la API", async () => {
    const { editionId } = await editionWithForm("DRAFT");
    const reading = await readEdition(editionId);
    expect(reading.status).toBe(404);
    const writeResponse = await postRegistration(editionId, { body: "{}" });
    expect(writeResponse.status).toBe(404);
  });
});
