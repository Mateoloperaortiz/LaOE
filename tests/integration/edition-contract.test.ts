import { createHash } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  CONTRACT_FILE_SLOTS,
  contractFileUrl,
  decideContractAs,
  listContracts,
  prepareContractUpload,
  requestContractAs,
} from "@/modules/finance";
import { appointment } from "@/modules/people/schema";
import { outbox } from "@/modules/system/schema";
import { deleteObject, putObject } from "@/shared/adapters/storage";
import { t } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedMember,
  seedTerm,
} from "../factories";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);

it("solo Finanzas de la edición puede preparar, entregar y consultar sus tres PDF. Firma la VP", async () => {
  const term = await seedTerm();
  const event = await seedEvent("inventiva", "INVENTIVA");
  const editionId = await seedEdition(event, "junio", "Edición de junio");
  const other = await seedEdition(event, "noviembre", "Edición de noviembre");
  const committeeId = await seedCommittee("artes", "Artes");
  const owner = { personId: await seedMember("finanzas-macro@ensayo.example"), ip: null };
  const vp = { personId: await seedMember("finanzas-vp@ensayo.example"), ip: null };
  await seedAppointment(vp.personId, term, "VP_FINANCE");
  const wrong = await seedMember("finanzas-otra@ensayo.example");
  const officer = await seedMacroeventDirector(owner.personId, term, editionId, "FINANZAS");
  await seedMacroeventDirector(wrong, term, other, "FINANZAS");
  await seedMacroeventDirector(wrong, term, editionId, "MERCADEO");
  const id = createId();
  const scope = { editionId };
  const data = Buffer.from("%PDF-1.4\nDocumentación de prueba\n%%EOF");
  const digest = createHash("sha256").update(data).digest("hex");
  const attachment = (name: string) => ({ digest, name: `${name}.pdf`, key: "" });
  const files = {
    contract: attachment("contrato"),
    legal: attachment("analisis"),
    coordinator: attachment("visto-bueno"),
  };
  const input = {
    id,
    title: "Montaje de la edición",
    supplier: "Proveedor de prueba",
    amount: 25000,
    files,
  };
  const cleanup: string[] = [];
  try {
    for (const slot of CONTRACT_FILE_SLOTS) {
      const upload = { id, slot, digest, byteSize: data.length };
      await expect(prepareContractUpload(wrong, scope, upload)).rejects.toThrow(t("T-032"));
      const { key } = await prepareContractUpload(owner.personId, scope, upload);
      files[slot].key = key;
      cleanup.push(key, `contracts/files/${id}/${slot}/${digest}`);
      await putObject(key, data, "application/octet-stream");
    }
    await expect(requestContractAs(owner, input, { committeeId })).rejects.toThrow(t("T-5174"));
    await expect(requestContractAs(owner, input, { editionId: other })).rejects.toThrow(
      t("T-5174"),
    );
    await expect(listContracts({ editionId, personId: wrong })).rejects.toThrow(t("T-032"));
    await requestContractAs(owner, input, scope);
    await expect(requestContractAs(owner, input, scope)).resolves.toEqual({ id });
    expect(await listContracts({ committeeId })).toHaveLength(0);
    expect(await listContracts({ pendingOnly: true })).toMatchObject([
      { id, committeeId: null, editionId, scopeName: "INVENTIVA · Edición de junio" },
    ]);
    const file = (personId: string) =>
      contractFileUrl(id, "coordinator", { all: false, committees: [committeeId], personId });
    expect(await file(wrong)).toBeNull();
    expect(await file(owner.personId)).toBeTruthy();
    await expect(decideContractAs(owner, id, { decision: "APPROVED" })).rejects.toThrow(
      t("T-5176"),
    );
    await decideContractAs(vp, id, { decision: "APPROVED" });
    expect(await listContracts({ ...scope, personId: owner.personId })).toMatchObject([
      { id, status: "APPROVED", decidedSeat: "VP_FINANCE" },
    ]);
    const notices = await getDb()
      .select({ body: outbox.payload })
      .from(outbox)
      .where(eq(outbox.eventType, "notification.requested"));
    expect(notices.map((notice) => notice.body)).toContainEqual(
      expect.objectContaining({
        dedupeKey: `contrato-decidido:${id}`,
        url: `/app/macroeventos/${editionId}/contratos`,
        recipients: [{ personId: owner.personId }],
      }),
    );
    await getDb().delete(appointment).where(eq(appointment.id, officer));
    await expect(requestContractAs(owner, input, scope)).rejects.toThrow(t("T-032"));
    expect(await file(owner.personId)).toBeNull();
  } finally {
    await Promise.all(cleanup.map((key) => deleteObject(key)));
  }
});
