import { createHash } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it, onTestFinished } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  creativeFileUrl,
  creativeMentoringFor,
  decideCreativeAs,
  listCreativeApprovals,
  prepareCreativeUpload,
  publishCreativeAs,
  requestCreativeAs,
} from "@/modules/comms";
import { announcement } from "@/modules/content/schema";
import { appointment } from "@/modules/people/schema";
import { auditLog, outbox } from "@/modules/system/schema";
import { deleteObject, putObject } from "@/shared/adapters/storage";
import { t, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedMember,
  seedTerm,
} from "../factories";
import { seedCreativePiece } from "../factories/creative";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);

const now = new Date("2026-09-13T15:00:00Z");
const actor = (personId: string) => ({ personId, ip: null });

async function setup() {
  const term = await seedTerm("2026-2");
  const event = await seedEvent("inventiva", "Inventiva");
  const editionId = await seedEdition(event, "anual", "Edición de prueba");
  const other = await seedEdition(event, "otra", "Segunda edición");
  const author = await seedMember("edicion-mercadeo@eafit.edu.co");
  const finance = await seedMember("edicion-finanzas@eafit.edu.co");
  const outside = await seedMember("edicion-otro@eafit.edu.co");
  const vp = await seedMember("edicion-vp@eafit.edu.co");
  await seedAppointment(vp, term, "VP_COMMUNICATIONS");
  const seat = await seedMacroeventDirector(author, term, editionId, "MERCADEO");
  await seedMacroeventDirector(finance, term, editionId, "FINANZAS");
  await seedMacroeventDirector(outside, term, other, "MERCADEO");
  return { editionId, other, author, finance, outside, vp, seat };
}

it("la edición solicita un aval de canal externo y registra la publicación solo después del aval", async () => {
  const { editionId, author, finance, outside, vp, seat, other } = await setup();
  const committeeId = await seedCommittee("piezas-aisladas", "Comité de prueba");
  const id = createId();
  const bytes = Buffer.from("Pieza sintética");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const upload = { id, digest, byteSize: bytes.length };
  const target = { editionId };
  for (const stranger of [finance, outside, vp]) {
    await expect(prepareCreativeUpload(stranger, target, upload, now)).rejects.toThrow(t("T-032"));
    await expect(listCreativeApprovals({ editionId, personId: stranger }, now)).rejects.toThrow(
      t("T-032"),
    );
  }
  const signed = await prepareCreativeUpload(author, target, upload, now);
  onTestFinished(async () => {
    await Promise.all([deleteObject(signed.key), deleteObject(`creatives/files/${id}/${digest}`)]);
  });
  await putObject(signed.key, bytes, "application/octet-stream");
  const input = {
    id,
    title: "Afiche de la edición",
    channel: "Perfil de Instagram",
    caption: "Encuentro de prueba",
    file: { key: signed.key, digest, name: "afiche.png" },
  };
  await expect(requestCreativeAs(actor(author), editionId, input, now)).rejects.toThrow(
    t("T-5180"),
  );
  for (const channel of [null, tList("T-5181")[0], "Canal\nformato"]) {
    await expect(
      requestCreativeAs(actor(author), target, { ...input, channel }, now),
    ).rejects.toThrow(t("T-5905"));
  }
  await expect(
    requestCreativeAs(actor(author), target, { ...input, marketingAssignmentId: "comite" }, now),
  ).rejects.toThrow(t("T-5905"));
  await requestCreativeAs(actor(author), target, input, now);
  await requestCreativeAs(actor(author), target, input, now);
  expect(await listCreativeApprovals({ committeeId })).toHaveLength(0);
  expect(await listCreativeApprovals({ pendingOnly: true })).toMatchObject([
    { id, committeeId: null, editionId, committeeName: "Inventiva · Edición de prueba" },
  ]);
  expect(await listCreativeApprovals({ editionId: other, personId: outside }, now)).toHaveLength(0);
  const access = { all: false, committees: [committeeId], readableCommittees: [committeeId] };
  for (const personId of [finance, outside]) {
    expect(await creativeFileUrl(id, { ...access, personId }, now)).toBeNull();
  }
  expect(await creativeFileUrl(id, { ...access, personId: author }, now)).toBeTruthy();
  await expect(publishCreativeAs(actor(author), target, id, now)).rejects.toThrow(t("T-5183"));
  await decideCreativeAs(actor(vp), id, { decision: "APPROVED" }, now);
  await expect(publishCreativeAs(actor(author), committeeId, id, now)).rejects.toThrow(t("T-032"));
  await expect(publishCreativeAs(actor(outside), target, id, now)).rejects.toThrow(t("T-032"));
  await expect(publishCreativeAs(actor(outside), { editionId: other }, id, now)).rejects.toThrow(
    t("T-032"),
  );
  await publishCreativeAs(actor(author), target, id, now);
  await publishCreativeAs(actor(author), target, id, now);
  expect(
    (await listCreativeApprovals({ editionId, personId: author }, now))[0]?.publishedById,
  ).toBe(author);
  expect((await creativeMentoringFor(author, now)).pieces).toHaveLength(0);
  expect(await getDb().select().from(announcement)).toHaveLength(0);
  expect(
    (await getDb().select().from(auditLog).where(eq(auditLog.entityId, id)))
      .map((x) => x.action)
      .sort(),
  ).toEqual(["creative.decided", "creative.published", "creative.requested"]);
  expect(
    (await getDb().select().from(outbox)).some(
      (x) => x.payload.url === `/app/macroeventos/${editionId}/piezas#${id}`,
    ),
  ).toBe(true);
  await getDb().delete(appointment).where(eq(appointment.id, seat));
  expect(await creativeFileUrl(id, { ...access, personId: author }, now)).toBeNull();
  await expect(requestCreativeAs(actor(author), target, input, now)).rejects.toThrow(t("T-032"));
  await expect(publishCreativeAs(actor(author), target, id, now)).rejects.toThrow(t("T-032"));
});

it("el esquema impide mezclar el alcance de dos expedientes o publicar una edición en cartelera", async () => {
  const { editionId } = await setup();
  const committeeId = await seedCommittee("comite-piezas", "Comité de prueba");
  const file = { title: "Pieza de prueba", fileName: "ejemplo.png", digest: "b".repeat(64) };
  await expect(
    seedCreativePiece({ ...file, committeeId, editionId, channel: "Redes" }),
  ).rejects.toThrow();
  await expect(seedCreativePiece({ ...file, editionId, channel: null })).rejects.toThrow();
  await expect(seedCreativePiece({ ...file, channel: "Redes" })).rejects.toThrow();
});
