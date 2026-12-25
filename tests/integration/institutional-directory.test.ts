import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import {
  addUnitContactAs,
  createUnitAs,
  listInstitutionalDirectory,
  saveDirectoryEntryAs,
} from "@/modules/crm";
import { tList } from "@/shared/copy";
import { seedMediaAsset, seedMember, seedTerm } from "../factories";
import { seedAppointee } from "../factories/appointee";
import { truncateAll } from "./db";

// El directorio institucional (ADR-197): lo edita la Presidencia sobre las dependencias («Unidad
// EAFIT») del CRM; Mi OE ve solo lo publicado y nunca el correo; la foto exige autorización.

const rejections = tList("T-5143");

async function setup() {
  const termId = await seedTerm();
  const presidentId = await seedAppointee(
    "presidencia.directorio@eafit.edu.co",
    termId,
    "PRESIDENT",
  );
  const memberId = await seedMember("miembro.directorio@eafit.edu.co");
  return {
    president: { personId: presidentId, ip: null },
    member: { personId: memberId, ip: null },
  };
}

describe("el directorio institucional", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("solo la Presidencia crea dependencias y suma a su gente", async () => {
    const { president, member } = await setup();

    await expect(createUnitAs(member, { name: "Desarrollo Estudiantil" })).rejects.toThrow(
      rejections[0],
    );
    const { id: unit } = await createUnitAs(president, { name: "Desarrollo Estudiantil" });
    await expect(
      addUnitContactAs(member, unit, {
        firstName: "Ana",
        lastName: "Sintética",
        email: "ana.sintetica@example.org",
        role: "Coordinadora de grupos estudiantiles",
      }),
    ).rejects.toThrow(rejections[0]);
    await addUnitContactAs(president, unit, {
      firstName: "Ana",
      lastName: "Sintética",
      email: "ana.sintetica@example.org",
      role: "Coordinadora de grupos estudiantiles",
    });

    const [everything] = await listInstitutionalDirectory({ publishedOnly: false });
    expect(everything?.people).toEqual([
      expect.objectContaining({ fullName: "Ana Sintética", published: false }),
    ]);
    // Sin publicar, Mi OE no la ve.
    expect(await listInstitutionalDirectory()).toEqual([]);
  });

  it("publica funciones y qué atiende, sin el correo, y la foto solo con autorización", async () => {
    const { president } = await setup();
    const { id: unit } = await createUnitAs(president, { name: "Bienestar Universitario" });
    const { id: contact } = await addUnitContactAs(president, unit, {
      firstName: "Luis",
      lastName: "Sintético",
      email: "luis.sintetico@example.org",
      role: "Profesional de bienestar",
    });
    const photo = await seedMediaAsset(`media/${"a".repeat(24)}.jpg`, {
      visibility: "PUBLIC",
      status: "READY",
    });

    await expect(
      saveDirectoryEntryAs(president, contact, {
        functions: "Acompaña a los grupos",
        handles: "Préstamo de espacios de bienestar",
        published: true,
        photoAssetId: photo,
        photoAuthorized: false,
      }),
    ).rejects.toThrow(rejections[2]);
    await saveDirectoryEntryAs(president, contact, {
      functions: "Acompaña a los grupos",
      handles: "Préstamo de espacios de bienestar",
      published: true,
      photoAssetId: photo,
      photoAuthorized: true,
    });

    const [published] = await listInstitutionalDirectory();
    expect(published).toMatchObject({ name: "Bienestar Universitario" });
    expect(published?.people[0]).toEqual({
      contactId: contact,
      fullName: "Luis Sintético",
      role: "Profesional de bienestar",
      functions: "Acompaña a los grupos",
      handles: "Préstamo de espacios de bienestar",
      published: true,
      photoAssetId: photo,
      photoAuthorized: true,
    });
    expect(JSON.stringify(published)).not.toContain("example.org");

    // Retirar la autorización la quita de la ficha junto con la foto.
    await saveDirectoryEntryAs(president, contact, {
      functions: "Acompaña a los grupos",
      handles: "Préstamo de espacios de bienestar",
      published: true,
      photoAssetId: null,
      photoAuthorized: false,
    });
    expect((await listInstitutionalDirectory())[0]?.people[0]).toMatchObject({
      photoAssetId: null,
      photoAuthorized: false,
    });
  });
});
