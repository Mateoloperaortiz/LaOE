import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { runCommand, SYSTEM_ACTOR } from "@/db/tx";
import { interaction } from "@/modules/crm/schema";
import {
  createForm,
  findOpenProspectForm,
  findOpenRegistrationForm,
  getPublicForm,
  listRegistrationsByPerson,
  listSubmissions,
  listSubmissionsByPerson,
  setFormActions,
  setFormFields,
  submitFormAs,
} from "@/modules/forms";
import { editionRegistration, formSubmission } from "@/modules/forms/schema";
import { endMembershipAs, hasLiveConsent } from "@/modules/people";
import { consent, person, personTag } from "@/modules/people/schema";
import { t } from "@/shared/copy";
import {
  seedEdition,
  seedEvent,
  type seedForm,
  seedMember,
  seedSubmission,
  seedTag,
} from "../factories";
import { openForm } from "../helpers/forms";
import { drainOutbox } from "../helpers/outbox";
import { truncateAll } from "./db";

// Formularios propios (ADR-013, ADR-037): envío público con vínculo por correo, consentimiento,
// acciones, honeypot, rate limit, una por correo, tope y ventana; borrado al salir.

const identity = { firstName: "Lu", lastName: "Gómez", email: "lu.gomez@eafit.edu.co" };
const fields = [
  { key: "motivo", label: "¿Por qué?", type: "TEXTAREA", required: true },
  { key: "phone", label: "Celular", type: "PHONE" },
  { key: "comite", label: "Comité", type: "SELECT", options: ["A3", "PIXEL"] },
];

const publicForm = (slug: string, overrides: Parameters<typeof seedForm>[1] = {}) =>
  openForm(slug, { fields, ...overrides });

/** Un envío anónimo con `identity` y consentimiento, salvo lo que la prueba cambie. */
const submit = (
  view: Awaited<ReturnType<typeof openForm>>["view"],
  answers: Record<string, string>,
  overrides: Partial<Parameters<typeof submitFormAs>[2]> = {},
) => submitFormAs(null, view, { identity, answers, consent: true, ip: null, ...overrides });

describe("envío de un formulario público", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("crea la persona como prospecto, registra el consentimiento y etiqueta en una transacción", async () => {
    const tag = await seedTag("Convocatoria");
    const { view } = await publicForm("admision", {
      actions: { createPerson: true, tagIds: [tag] },
    });
    const result = await submitFormAs(null, view, {
      identity,
      answers: { motivo: "Quiero aportar", phone: "3001234567", comite: "A3" },
      consent: true,
      ip: "10.0.0.1",
      userAgent: "vitest",
    });
    expect(result.ok).toBe(true);
    const [who] = await getDb().select().from(person).where(eq(person.email, identity.email));
    expect(who).toMatchObject({ stage: "PROSPECT", source: "FORM", phone: "+573001234567" });
    if (!who) throw new Error("person");
    expect(await hasLiveConsent(who.id, "DATA_PROCESSING")).toBe(true);
    const [row] = await getDb().select().from(consent).where(eq(consent.personId, who.id));
    expect(row).toMatchObject({ source: "FORM", ip: "10.0.0.1" });
    expect(
      await getDb().select().from(personTag).where(eq(personTag.personId, who.id)),
    ).toHaveLength(1);
    const [stored] = await getDb().select().from(formSubmission);
    expect(stored).toMatchObject({
      personId: who.id,
      email: identity.email,
      answers: { motivo: "Quiero aportar", phone: "+573001234567", comite: "A3" },
      ip: "10.0.0.1",
    });
    expect(stored?.consentAcceptedAt).toBeInstanceOf(Date);
    await drainOutbox();
    const timeline = await getDb()
      .select()
      .from(interaction)
      .where(eq(interaction.personId, who.id));
    expect(timeline.map((item) => item.kind)).toContain("FORM");
    expect(timeline.find((item) => item.kind === "FORM")?.summary).toBe(
      t("T-1046").split(" · ")[0]?.replace("{formulario}", "admision"),
    );
  });

  it("vincula a la persona existente sin tocarla y nunca crea miembros", async () => {
    const memberId = await seedMember("miembro@eafit.edu.co", { firstName: "Ana" });
    const { view } = await publicForm("avisame");
    const result = await submitFormAs(null, view, {
      identity: { firstName: "Otro", lastName: "Nombre", email: "MIEMBRO@eafit.edu.co" },
      answers: { motivo: "Avisame" },
      consent: true,
      ip: null,
    });
    expect(result.ok).toBe(true);
    const [who] = await getDb().select().from(person).where(eq(person.id, memberId));
    expect(who).toMatchObject({ firstName: "Ana", stage: "MEMBER" });
    expect(await getDb().select().from(person)).toHaveLength(1);
    expect((await listSubmissionsByPerson(memberId))[0]?.email).toBe("miembro@eafit.edu.co");
  });

  it("el honeypot no guarda, el rate limit por IP corta y una respuesta por correo salvo allowMultiple", async () => {
    const { view } = await publicForm("admision");
    const trap = await submit(view, { motivo: "bot" }, { honeypot: "http://spam", ip: "10.0.0.2" });
    expect(trap).toMatchObject({ ok: true, honeypot: true, submissionId: null });
    expect(await getDb().select().from(formSubmission)).toHaveLength(0);
    for (let i = 0; i < 10; i += 1) {
      await seedSubmission(view.id, `otro${i}@gmail.com`, { ip: "10.0.0.3" });
    }
    const limited = await submit(view, { motivo: "Quiero" }, { ip: "10.0.0.3" });
    expect(limited).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    const first = await submit(view, { motivo: "Quiero" }, { ip: "10.0.0.4" });
    expect(first.ok).toBe(true);
    const duplicate = await submit(view, { motivo: "Otra vez" }, { ip: "10.0.0.4" });
    expect(duplicate).toMatchObject({ ok: false, code: "DUPLICATE", errors: { email: "T-862" } });
    const { view: multiple } = await publicForm("encuesta", { allowMultiple: true });
    for (const _ of [1, 2]) {
      const again = await submit(multiple, { motivo: "Sí" }, { ip: "10.0.0.5" });
      expect(again.ok).toBe(true);
    }
    expect(
      (await listSubmissions({ formId: multiple.id, q: "", page: 1, pageSize: 10 })).total,
    ).toBe(2);
  });

  it("respeta consentimiento, obligatorios, tope y ventana", async () => {
    const { view } = await publicForm("admision", { maxSubmissions: 1 });
    const noConsent = await submit(view, { motivo: "Quiero" }, { consent: false });
    expect(noConsent).toMatchObject({ ok: false, code: "CONSENT", errors: { consent: "T-858" } });
    const invalid = await submit(
      view,
      { motivo: "", comite: "OTRO" },
      { identity: { ...identity, email: "no-es-correo" } },
    );
    expect(invalid).toMatchObject({ ok: false, code: "INVALID" });
    if (!invalid.ok) {
      expect(invalid.errors).toEqual({ email: "T-854" });
    }
    const badAnswers = await submit(view, { motivo: "", comite: "OTRO" });
    expect(badAnswers).toMatchObject({
      ok: false,
      errors: { motivo: "T-853", comite: "T-856" },
    });
    await seedSubmission(view.id, "lleno@gmail.com");
    const full = await submit(view, { motivo: "Tarde" });
    expect(full).toMatchObject({ ok: false, code: "FULL" });
    const { view: closed } = await publicForm("cerrado", { status: "CLOSED" });
    expect(await submit(closed, { motivo: "x" })).toMatchObject({ ok: false, code: "CLOSED" });
    const { view: future } = await publicForm("futuro", {
      opensAt: new Date(Date.now() + 86_400_000),
    });
    expect(future.state).toBe("CLOSED");
  });

  it("un formulario de miembros toma la persona del actor y la inscribe a la edición", async () => {
    const memberId = await seedMember("inscrita@eafit.edu.co");
    expect(await getDb().select().from(person).where(eq(person.id, memberId))).toHaveLength(1);
    const eventId = await seedEvent("dias-eafit", "Días EAFIT", {
      id: "evt0000000000000000000001",
      publicationStatus: "PUBLISHED",
      sortOrder: 1,
    });
    const editionId = await seedEdition(eventId, "2026-2", "2026-2", {
      id: "edi0000000000000000000001",
      startsAt: new Date(Date.now() + 10 * 86_400_000),
      publicationStatus: "PUBLISHED",
    });
    const { view } = await publicForm("inscripcion", {
      audience: "MEMBERS",
      fields: [],
      actions: { createPerson: true, editionId },
    });
    expect((await findOpenRegistrationForm(editionId))?.id).toBe(view.id);
    const actor = { personId: memberId, email: "inscrita@eafit.edu.co", firstName: "Ana" };
    const result = await submitFormAs(actor, view, {
      answers: {},
      consent: false,
      ip: null,
    });
    expect(result).toMatchObject({ ok: true, registered: true });
    const registrations = await getDb().select().from(editionRegistration);
    expect(registrations).toHaveLength(1);
    expect(registrations[0]).toMatchObject({ editionId, personId: memberId });
    expect((await listRegistrationsByPerson(memberId))[0]?.editionName).toBe("Días EAFIT · 2026-2");
    const again = await submitFormAs(actor, view, {
      answers: {},
      consent: false,
      ip: null,
    });
    expect(again).toMatchObject({ ok: false, code: "DUPLICATE" });
  });

  it("salir de la OE borra las respuestas por outbox", async () => {
    const memberId = await seedMember("saliente@eafit.edu.co");
    const { view } = await publicForm("encuesta");
    await seedSubmission(view.id, "saliente@eafit.edu.co", { personId: memberId });
    await endMembershipAs(SYSTEM_ACTOR, memberId, {
      endReason: "RESIGNATION",
      memorialConsent: false,
      contactConsent: false,
    });
    await drainOutbox();
    expect(await getDb().select().from(formSubmission)).toHaveLength(0);
  });
});

describe("constructor y apertura", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("crea, guarda campos y acciones, y encuentra el formulario de prospecto abierto", async () => {
    const created = await runCommand(SYSTEM_ACTOR, (ctx) =>
      createForm(ctx, {
        slug: "avisame",
        title: "Avisame",
        description: "",
        audience: "PUBLIC",
        status: "OPEN",
        allowMultiple: false,
        consentRequired: true,
      }),
    );
    await expect(
      runCommand(SYSTEM_ACTOR, (ctx) =>
        createForm(ctx, {
          slug: "avisame",
          title: "Repetido",
          description: "",
          audience: "PUBLIC",
          status: "DRAFT",
          allowMultiple: false,
          consentRequired: true,
        }),
      ),
    ).rejects.toThrow(t("T-915"));
    await expect(
      runCommand(SYSTEM_ACTOR, (ctx) =>
        setFormFields(ctx, created.id, [
          { key: "a", label: "A", type: "TEXT" },
          { key: "a", label: "B", type: "TEXT" },
        ]),
      ),
    ).rejects.toThrow(t("T-926"));
    await runCommand(SYSTEM_ACTOR, (ctx) => setFormFields(ctx, created.id, fields));
    const actions = await runCommand(SYSTEM_ACTOR, (ctx) =>
      setFormActions(ctx, created.id, { createPerson: true }),
    );
    expect(actions).toEqual({ createPerson: true, tagIds: [] });
    expect((await findOpenProspectForm())?.id).toBe(created.id);
    const view = await getPublicForm("avisame");
    expect(view?.parsedFields).toHaveLength(3);
    expect(view?.state).toBe("OPEN");
    const [row] = await getDb()
      .select()
      .from(formSubmission)
      .where(and(eq(formSubmission.formId, created.id), eq(formSubmission.email, "x")));
    expect(row).toBeUndefined();
  });
});
