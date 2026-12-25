import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { submitFormAs } from "@/modules/forms";
import { editionRegistration, formSubmission } from "@/modules/forms/schema";
import { seedEdition, seedEvent, seedSubmission } from "../factories";
import { allAtOnce, seedCrowd } from "../helpers/crowd";
import { openForm } from "../helpers/forms";
import { warmPool } from "../helpers/pool";
import { truncateAll } from "./db";

// Ningún índice único cubre el tope ni «una por correo»: el candado de la fila del formulario es la
// única defensa. Sin él, el formulario que no crea persona deja entrar dos respuestas y el que la
// crea falla en el `insert` repetido de la persona.

const fields = [{ key: "motivo", label: "¿Por qué?", type: "TEXTAREA", required: true }];

type PublicForm = Awaited<ReturnType<typeof openForm>>["view"];

function send(view: PublicForm, email: string) {
  return submitFormAs(null, view, {
    identity: { firstName: "Lu", lastName: "Gómez", email },
    answers: { motivo: "Quiero aportar" },
    consent: true,
    ip: null,
  });
}

function submissionsOf(formId: string) {
  return getDb().select().from(formSubmission).where(eq(formSubmission.formId, formId));
}

describe("envíos a la vez al mismo formulario", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("tres envíos a la vez por el último cupo: entra uno y los otros dos reciben que el formulario está lleno", async () => {
    const { id, view } = await openForm("ultimo-cupo", { fields, maxSubmissions: 2 });
    await seedSubmission(id, "primera@gmail.com");

    await warmPool();
    const results = await Promise.all(
      ["ana", "bruno", "carla"].map((name) => send(view, `${name}.cupo@eafit.edu.co`)),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    // Los que esperaron el candado del formulario ya contaron la respuesta del que entró.
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, code: "FULL", errors: {} },
      { ok: false, code: "FULL", errors: {} },
    ]);
    expect(await submissionsOf(id)).toHaveLength(2);
  });

  it.each<[string, Record<string, unknown>]>([
    ["que no crea persona", {}],
    ["que crea a la persona", { createPerson: true }],
  ])("dos envíos a la vez con el mismo correo a un formulario de una respuesta por persona %s: entra uno y el otro recibe que ya respondió", async (_kind, actions) => {
    const { id, view } = await openForm("una-por-correo", { fields, actions });

    await warmPool();
    const results = await Promise.all([
      send(view, "repetida@eafit.edu.co"),
      send(view, "repetida@eafit.edu.co"),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, code: "DUPLICATE", errors: { email: "T-862" } },
    ]);
    expect(await submissionsOf(id)).toHaveLength(1);
  });

  it("se inscriben todos a la vez, más gente que conexiones: entran todos, cada uno con su entrada", async () => {
    const editionId = await seedEdition(
      await seedEvent("cupo-abierto", "Cupo abierto"),
      "2026",
      "Cupo abierto 2026",
    );
    const { id, view } = await openForm("inscripcion-abierta", { fields, actions: { editionId } });
    const people = await seedCrowd("inscribe.formulario");

    const results = await allAtOnce(people, (person) => send(view, person.email));

    expect(results.filter((result) => !result.ok)).toEqual([]);
    const submissions = await submissionsOf(id);
    expect(submissions.map((row) => row.personId).sort()).toEqual(
      people.map((person) => person.id).sort(),
    );
    const tickets = results.map((result) => (result.ok ? result.ticket : null));
    expect(new Set(tickets.filter(Boolean)).size).toBe(people.length);
    expect(
      await getDb().$count(editionRegistration, eq(editionRegistration.editionId, editionId)),
    ).toBe(people.length);
  });
});
