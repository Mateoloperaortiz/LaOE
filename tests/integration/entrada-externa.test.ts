import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { getEnv } from "@/env";
import { getTicket, submitFormAs, ticketCounts } from "@/modules/forms";
import { checkInTicketAs } from "@/modules/forms/domain/tickets";
import { t } from "@/shared/copy";
import { seedEdition, seedEvent } from "../factories";
import { openForm } from "../helpers/forms";
import { truncateAll } from "./db";

// La entrada externa y la inscripción por la API (ADR-187): cada inscripción a una edición lleva su
// entrada; la puerta la lee una vez; y un frontend delgado inscribe por `POST /api/v1/…`.

const { GET } = await import("@/app/api/v1/ediciones/[id]/route");
const { POST } = await import("@/app/api/v1/ediciones/[id]/inscripciones/route");

beforeEach(truncateAll);
afterAll(() => closeDb());

const admin = { personId: null, ip: null };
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
    expect(await checkInTicketAs(admin, editionId, link)).toEqual({
      ok: true,
      message: t("T-5028", { nombre: "Sara Visitante" }),
    });
    const second = await checkInTicketAs(admin, editionId, result.ticket);
    expect(second.ok).toBe(false);
    expect(second.message).toContain("Sara Visitante");
    expect(await checkInTicketAs(admin, "otra-edicion-0000", result.ticket)).toEqual({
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
    const reading = await GET(
      new Request(`http://casa.test/api/v1/ediciones/${editionId}`),
      context(editionId),
    );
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
      POST(
        new Request(`http://casa.test/api/v1/ediciones/${editionId}/inscripciones`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-real-ip": "10.0.0.7" },
          body: JSON.stringify(body),
        }),
        context(editionId),
      );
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
    const garbage = await POST(
      new Request(`http://casa.test/api/v1/ediciones/${editionId}/inscripciones`, {
        method: "POST",
        body: "no es json",
      }),
      context(editionId),
    );
    expect(garbage.status).toBe(400);
  });

  it("una edición en borrador no existe para la API", async () => {
    const { editionId } = await editionWithForm("DRAFT");
    const reading = await GET(
      new Request(`http://casa.test/api/v1/ediciones/${editionId}`),
      context(editionId),
    );
    expect(reading.status).toBe(404);
    const writeResponse = await POST(
      new Request(`http://casa.test/api/v1/ediciones/${editionId}/inscripciones`, {
        method: "POST",
        body: "{}",
      }),
      context(editionId),
    );
    expect(writeResponse.status).toBe(404);
  });
});
