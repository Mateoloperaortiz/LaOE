import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { submitFormAs } from "@/modules/forms";
import { seedMember } from "../factories";
import { openForm } from "../helpers/forms";
import { anonymize } from "../helpers/gh";
import { drainOutbox } from "../helpers/outbox";
import { auditRows } from "../helpers/records";
import { truncateAll } from "./db";

// Lo que la auditoría guarda de una respuesta a un formulario. La entrada es de la entidad `form`,
// así que la anonimización, que solo limpia la auditoría de la entidad `person` (ADR-030), no la
// toca: lo que guarde junto al id de la persona se queda.

const admin = { personId: null, ip: null };

/** Lo que quedó en `after` de cada `submission.received`. */
async function receivedAudits(): Promise<unknown[]> {
  const rows = await auditRows("submission.received");
  return rows.map((row) => row.after);
}

describe("auditoría de una respuesta a un formulario", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("la respuesta de un miembro queda con su id y el de la respuesta, sin su correo, y así sigue después de anonimizarlo", async () => {
    const email = "responde.interno@eafit.edu.co";
    const personId = await seedMember(email, { firstName: "Ana" });
    const { view } = await openForm("encuesta-interna", { fields: [], audience: "MEMBERS" });
    const result = await submitFormAs({ personId, email, firstName: "Ana" }, view, {
      answers: {},
      consent: false,
      ip: null,
    });
    if (!result.ok || !result.submissionId) throw new Error("submission");

    expect(await receivedAudits()).toEqual([{ submissionId: result.submissionId, personId }]);

    await anonymize(personId);
    await drainOutbox();
    // El par que volvía a identificar a la persona era su id junto a su correo: ya no se escribe.
    const audits = await receivedAudits();
    expect(audits).toEqual([{ submissionId: result.submissionId, personId }]);
    expect(JSON.stringify(audits)).not.toContain(email);
  });

  it("la respuesta pública de alguien que no es persona de la casa queda identificada por el id de la respuesta", async () => {
    const email = "visitante@example.com";
    const { view } = await openForm("contacto", { fields: [], actions: { createPerson: false } });
    const result = await submitFormAs(null, view, {
      identity: { firstName: "Lu", lastName: "Gómez", email },
      answers: {},
      consent: true,
      ip: "10.0.0.1",
      userAgent: "vitest",
    });
    if (!result.ok || !result.submissionId) throw new Error("submission");

    const audits = await receivedAudits();
    expect(audits).toEqual([{ submissionId: result.submissionId, personId: null }]);
    expect(JSON.stringify(audits)).not.toContain(email);
  });
});
