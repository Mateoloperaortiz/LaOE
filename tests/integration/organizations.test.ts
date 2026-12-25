import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import {
  addContactAs,
  addOrganizationNoteAs,
  createExternalContactAs,
  createOrganizationAs,
  createTaskAs,
  getOrganization,
  listContacts,
  listOrganizationInteractions,
  listOrganizationsOfPerson,
  listTasks,
  removeContactAs,
  searchOrganizations,
  setOrganizationTagsAs,
  setPrimaryContactAs,
  updateOrganizationAs,
} from "@/modules/crm";
import { person } from "@/modules/people/schema";
import { t } from "@/shared/copy";
import { seedMember, seedOrganization, seedPerson, seedTag } from "../factories";
import { truncateAll } from "./db";

// Organizaciones y contactos (ADR-037): nombre único sin mayúsculas, contactos solo externos, un
// principal por organización, notas y tareas con sujeto organización, etiquetas y búsqueda.

describe("organizaciones", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("crea y edita con nombre único sin distinguir mayúsculas", async () => {
    const created = await createOrganizationAs(SYSTEM_ACTOR, {
      name: "Bienestar Universitario",
      kind: "EAFIT_UNIT",
      notes: "Apoya las integraciones.",
    });
    await expect(
      createOrganizationAs(SYSTEM_ACTOR, {
        name: "bienestar universitario",
        kind: "OTHER",
        notes: "",
      }),
    ).rejects.toThrow(t("T-950"));
    await updateOrganizationAs(SYSTEM_ACTOR, created.id, {
      name: "Bienestar Universitario",
      kind: "EAFIT_UNIT",
      website: "https://www.eafit.edu.co/bienestar",
      notes: "",
    });
    const row = await getOrganization(created.id);
    expect(row).toMatchObject({ website: "https://www.eafit.edu.co/bienestar", contactCount: 0 });
    expect((await searchOrganizations("bienest"))[0]?.id).toBe(created.id);
  });

  it("los contactos son personas externas, uno solo es el principal y se pueden quitar", async () => {
    const organizationId = await seedOrganization("Bancolombia");
    const member = await seedMember("miembro@eafit.edu.co");
    await expect(
      addContactAs(SYSTEM_ACTOR, organizationId, { personId: member, isPrimary: false }),
    ).rejects.toThrow(t("T-956"));
    const first = await createExternalContactAs(SYSTEM_ACTOR, organizationId, {
      firstName: "Clara",
      lastName: "Ruiz",
      email: "clara@bancolombia.test",
      phone: "3001234567",
      role: "Gerente de marca",
      isPrimary: true,
    });
    const [who] = await getDb().select().from(person).where(eq(person.id, first.personId));
    expect(who).toMatchObject({ kind: "EXTERNAL", stage: "PROSPECT", phone: "+573001234567" });
    const external = await seedPerson("otro@bancolombia.test", { kind: "EXTERNAL" });
    await addContactAs(SYSTEM_ACTOR, organizationId, { personId: external, isPrimary: true });
    await expect(
      addContactAs(SYSTEM_ACTOR, organizationId, { personId: external, isPrimary: false }),
    ).rejects.toThrow(t("T-957"));
    const contacts = await listContacts(organizationId);
    expect(contacts.map((item) => [item.personId, item.isPrimary])).toEqual([
      [external, true],
      [first.personId, false],
    ]);
    await setPrimaryContactAs(SYSTEM_ACTOR, organizationId, first.personId);
    const updated = await listContacts(organizationId);
    expect(updated.find((item) => item.isPrimary)?.personId).toBe(first.personId);
    expect((await listOrganizationsOfPerson(first.personId))[0]).toMatchObject({
      name: "Bancolombia",
      isPrimary: true,
    });
    expect(await removeContactAs(SYSTEM_ACTOR, organizationId, external)).toBe(true);
    expect(await removeContactAs(SYSTEM_ACTOR, organizationId, external)).toBe(false);
    expect((await getOrganization(organizationId))?.contactCount).toBe(1);
  });

  it("guarda notas y tareas sobre la organización y etiquetas", async () => {
    const organizationId = await seedOrganization("Postobón");
    const adminId = await seedMember("admin@eafit.edu.co");
    const actor = { personId: adminId, ip: null };
    await addOrganizationNoteAs(actor, organizationId, "Reunión el martes con la gerencia.");
    const timeline = await listOrganizationInteractions(organizationId);
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      kind: "NOTE",
      summary: "Reunión el martes con la gerencia.",
    });
    await createTaskAs(actor, { title: "Enviar propuesta", kind: "GENERAL", organizationId });
    const tasks = await listTasks({ q: "", organizationId, page: 1, pageSize: 10 });
    expect(tasks.rows[0]).toMatchObject({ organizationId, organizationName: "Postobón" });
    const tagId = await seedTag("Patrocinador");
    await setOrganizationTagsAs(actor, organizationId, [tagId]);
    expect((await getOrganization(organizationId))?.tagNames).toEqual(["Patrocinador"]);
    await setOrganizationTagsAs(actor, organizationId, []);
    expect((await getOrganization(organizationId))?.tagNames).toEqual([]);
  });
});
