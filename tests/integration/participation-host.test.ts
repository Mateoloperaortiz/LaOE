import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import { issueCarnet, readCarnet } from "@/modules/identity/domain/carnet";
import { getOrCreateCarnetToken } from "@/modules/identity/domain/carnet-token";
import { checkInSelfAs, hostCheckInAs } from "@/modules/participation/domain/commands";
import { buildLiveSnapshot, checkInLink } from "@/modules/participation/domain/live";
import { getOccasion } from "@/modules/participation/domain/occasion-reads";
import { rotatingCodeAt } from "@/modules/participation/domain/rotating-code-pure";
import { searchMembersByName } from "@/modules/people/domain/people-reads";
import { currentTermCode, seedMember, seedOccasion, seedTerm } from "../factories";
import { truncateAll } from "./db";

/** El snapshot de una ocasión leída por su id, como la leen la ruta del sondeo y la consola. */
async function liveSnapshotOf(id: string, now?: Date) {
  const row = await getOccasion(id);
  if (!row) throw new Error("la ocasión no existe");
  return buildLiveSnapshot(row, now);
}

describe("modo anfitrión y consola en vivo", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());

  it("lee el carnet con el secreto de la app: válido, vencido y manipulado", async () => {
    const personId = await seedMember("carnet@eafit.edu.co");
    const carnet = await issueCarnet(personId);
    const read = await readCarnet(carnet.token);
    expect(read.ok && read.personId).toBe(personId);
    const expired = await readCarnet(carnet.token, new Date(carnet.expiresAt.getTime() + 1000));
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.reason).toBe("EXPIRED");
    const tampered = await readCarnet(`${carnet.token.slice(0, -4)}AAAA`);
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) expect(tampered.reason).toBe("BAD_SIGNATURE");
    expect((await readCarnet("basura")).ok).toBe(false);
  });

  it("el anfitrión registra un check-in al escanear el carnet persistente oe2", async () => {
    const termId = await seedTerm(currentTermCode());
    const personId = await seedMember("billetera@eafit.edu.co");
    const hostId = await seedMember("anfitrion@eafit.edu.co");
    const { id } = await seedOccasion(termId);
    const read = await readCarnet(await getOrCreateCarnetToken(personId));
    if (!read.ok) throw new Error("No se pudo leer el carnet de billetera");
    expect(read.source).toBe("WALLET");
    await hostCheckInAs(
      { personId: hostId, ip: null },
      { occasionId: id, personId: read.personId, personName: "Persona Sintética", source: "HOST" },
    );
    const snapshot = await liveSnapshotOf(id);
    expect(snapshot.counts.APPROVED).toBe(1);
    expect(snapshot.recent[0]?.source).toBe("HOST");
  });

  it("confirma un escaneo repetido y la cola de ADMIN respeta el cierre", async () => {
    const termId = await seedTerm(currentTermCode());
    const personId = await seedMember("carnet.cola@eafit.edu.co");
    const operator = await seedMember("anfitrion.cola@eafit.edu.co");
    const occasion = await seedOccasion(termId);
    const actor = { personId: operator, ip: null };
    const input = {
      occasionId: occasion.id,
      personId,
      personName: "Persona Sintética",
      source: "ADMIN" as const,
    };
    const [first, repeated] = await Promise.all([
      hostCheckInAs(actor, { ...input, scan: "LIVE" }),
      hostCheckInAs(actor, { ...input, scan: "LIVE" }),
    ]);
    expect(repeated).toEqual(first);
    expect(await hostCheckInAs(actor, { ...input, scan: "QUEUED" })).toEqual(first);
    expect((await liveSnapshotOf(occasion.id)).counts.APPROVED).toBe(1);
    const closed = await seedOccasion(termId, { status: "CLOSED" });
    await expect(
      hostCheckInAs(actor, { ...input, occasionId: closed.id, scan: "QUEUED" }),
    ).rejects.toThrow();
    expect((await liveSnapshotOf(closed.id)).counts.APPROVED).toBe(0);
    await hostCheckInAs(actor, { ...input, occasionId: closed.id });
    expect((await liveSnapshotOf(closed.id)).counts.APPROVED).toBe(1);
  });

  it("la búsqueda por nombre del anfitrión nunca devuelve correos", async () => {
    await seedMember("ana.perez@eafit.edu.co", { firstName: "Ana", lastName: "Pérez" });
    const found = await searchMembersByName("Ana");
    expect(found.map((item) => item.fullName)).toContain("Ana Pérez");
    expect(Object.keys(found[0] ?? {})).not.toContain("email");
  });

  it("el snapshot en vivo cuenta por estado, lista los últimos con nombre y embebe el código en el QR", async () => {
    const termId = await seedTerm(currentTermCode());
    const host = await seedMember("host@eafit.edu.co", { firstName: "Líder", lastName: "Comité" });
    const a = await seedMember("a@eafit.edu.co", { firstName: "Ana", lastName: "Uno" });
    const b = await seedMember("b@eafit.edu.co", { firstName: "Beto", lastName: "Dos" });
    const secret = "secreto-vivo";
    const { id, publicId } = await seedOccasion(termId, {
      approval: "MANUAL",
      requireRotatingCode: true,
      rotatingSecret: secret,
    });
    const now = new Date();
    await checkInSelfAs(
      { personId: a, ip: null },
      { publicId, code: rotatingCodeAt(secret, id, now) },
    );
    await hostCheckInAs(
      { personId: host, ip: null },
      { occasionId: id, personId: b, personName: "Beto Dos", source: "HOST" },
    );
    const snapshot = await liveSnapshotOf(id, now);
    expect(snapshot.counts).toEqual({
      PENDING: 1,
      APPROVED: 1,
      REJECTED: 0,
      CANCELLED: 0,
      EXCUSED: 0,
    });
    expect(snapshot.recent.map((item) => [item.name, item.status, item.source])).toEqual([
      ["Beto Dos", "APPROVED", "HOST"],
      ["Ana Uno", "PENDING", "SELF_QR"],
    ]);
    expect(snapshot.code?.value).toBe(rotatingCodeAt(secret, id, now));
    expect(snapshot.link).toBe(checkInLink(publicId, snapshot.code?.value ?? null));
    expect(snapshot.link).toContain(`/a/${publicId}?c=`);
    expect(snapshot.qrSvg.startsWith("<svg")).toBe(true);
  });
});
