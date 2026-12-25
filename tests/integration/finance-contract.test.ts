import { createId } from "@paralleldrive/cuid2";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  contractFileUrl,
  decideContractAs,
  listContracts,
  prepareContractUpload,
  requestContractAs,
} from "@/modules/finance";
import { deleteObject, headObject, putObject } from "@/shared/adapters/storage";
import { t } from "@/shared/copy";
import { sha256Hex } from "@/shared/lib/sha256";
import { seedAppointment, seedCommittee, seedMember, seedTerm } from "../factories";
import { actor } from "../factories/actor";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

const SLOTS = ["contract", "legal", "coordinator"] as const;

it("la Presidencia puede registrar la firma con la VP titular presente, solo después de adjuntar los tres archivos", async () => {
  const now = new Date("2026-09-13T15:00:00Z");
  const id = createId();
  const committeeId = await seedCommittee("musica", "Música");
  const scope = { committeeId };
  const requester = actor(await seedMember("fin-contrato@eafit.edu.co"));
  const president = actor(await seedMember("presi-contrato@eafit.edu.co"));
  const vp = actor(await seedMember("vp-contrato@eafit.edu.co"));
  const termId = await seedTerm("2026-2");
  await seedAppointment(president.personId, termId, "PRESIDENT");
  await seedAppointment(vp.personId, termId, "VP_FINANCE");
  const file = (name: string) => ({
    name,
    digest: sha256Hex(name),
    key: "",
  });
  const files = {
    contract: file("contrato.pdf"),
    legal: file("concepto.pdf"),
    coordinator: file("visto-bueno.pdf"),
  };
  const input = {
    id,
    title: "Alquiler del escenario",
    supplier: "Teatro de prueba",
    amount: 32000,
    files,
  };
  const send = () => requestContractAs(requester, input, scope, now);
  const cleanup: string[] = SLOTS.map(
    (slot) => `contracts/files/${id}/${slot}/${files[slot].digest}`,
  );
  try {
    for (const slot of SLOTS) {
      const attachment = files[slot];
      const { key } = await prepareContractUpload(requester.personId, scope, {
        id,
        slot,
        digest: attachment.digest,
        byteSize: Buffer.byteLength(attachment.name),
      });
      attachment.key = key;
      cleanup.push(key);
      if (slot === "coordinator") {
        await expect(send()).rejects.toThrow(t("T-5174"));
        expect(await listContracts(scope)).toHaveLength(0);
      }
      await putObject(key, attachment.name, "application/octet-stream");
    }
    await putObject(files.legal.key, "Cambio posterior", "application/octet-stream");
    await expect(send()).rejects.toThrow(t("T-5174"));
    await putObject(files.legal.key, files.legal.name, "application/octet-stream");
    const sent = await send();
    expect(await send()).toEqual(sent);
    expect(
      await contractFileUrl(id, "legal", { all: false, committees: ["otro-comite"] }),
    ).toBeNull();
    const signedUrl = await contractFileUrl(id, "legal", { all: false, committees: [committeeId] });
    if (!signedUrl) throw new Error("Falta el respaldo jurídico");
    await putObject(files.legal.key, "Copia temporal nueva", "application/octet-stream");
    expect(await (await fetch(signedUrl)).text()).toBe(files.legal.name);
    await expect(decideContractAs(requester, id, { decision: "APPROVED" }, now)).rejects.toThrow(
      t("T-5176"),
    );
    await decideContractAs(president, id, { decision: "APPROVED" }, now);
    await expect(decideContractAs(vp, id, { decision: "APPROVED" }, now)).rejects.toThrow(
      t("T-2296"),
    );
    const [row] = await listContracts(scope);
    expect(row).toMatchObject({
      id,
      status: "APPROVED",
      decidedSeat: "PRESIDENT",
      decidedById: president.personId,
      files: { legal: { name: "concepto.pdf", digest: files.legal.digest } },
    });
  } finally {
    await Promise.all(cleanup.map((key) => deleteObject(key)));
  }
});

it("si el cierre de la transacción falla, el expediente no deja archivos sin fila en el bucket", async () => {
  const now = new Date("2026-09-13T15:00:00Z");
  const id = createId();
  const committeeId = await seedCommittee("teatro", "Teatro");
  const scope = { committeeId };
  const requester = actor(await seedMember("fin-cierre@eafit.edu.co"));
  const vp = await seedMember("vp-cierre@eafit.edu.co");
  await seedAppointment(vp, await seedTerm("2026-2"), "VP_FINANCE");
  const files = Object.fromEntries(
    SLOTS.map((slot) => [slot, { name: `${slot}.pdf`, digest: sha256Hex(slot), key: "" }]),
  ) as Record<(typeof SLOTS)[number], { name: string; digest: string; key: string }>;
  const archived = SLOTS.map((slot) => `contracts/files/${id}/${slot}/${files[slot].digest}`);
  const cleanup = [...archived];
  try {
    for (const slot of SLOTS) {
      const up = await prepareContractUpload(requester.personId, scope, {
        id,
        slot,
        digest: files[slot].digest,
        byteSize: Buffer.byteLength(slot),
      });
      files[slot].key = up.key;
      cleanup.push(up.key);
      await putObject(up.key, slot, "application/octet-stream");
    }
    // La transacción hace todo su trabajo y falla al cerrarse, como un commit que no llega.
    const db = getDb();
    const transaction = db.transaction.bind(db);
    vi.spyOn(db, "transaction").mockImplementationOnce(((work, config) =>
      transaction(async (tx) => {
        await work(tx);
        throw new Error("El cierre de la transacción falló");
      }, config)) as typeof db.transaction);
    await expect(
      requestContractAs(
        requester,
        { id, title: "Sonido del montaje", supplier: "Proveedor de prueba", amount: 1000, files },
        scope,
        now,
      ),
    ).rejects.toThrow("El cierre de la transacción falló");
    expect(await listContracts(scope)).toHaveLength(0);
    for (const key of archived) expect(await headObject(key)).toBeNull();
  } finally {
    await Promise.all(cleanup.map((key) => deleteObject(key)));
  }
});
