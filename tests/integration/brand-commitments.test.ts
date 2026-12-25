import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  brandFormFor,
  canAccessBrandCommitments,
  createBrandCommitmentAs,
  getBrandCommitment,
  listBrandCommitments,
  updateBrandCommitmentAs,
} from "@/modules/crm";
import { financeContract } from "@/modules/finance/schema";
import { committeeRoleAssignment } from "@/modules/people/schema";
import { auditLog } from "@/modules/system/schema";
import { t } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedTerm,
  seedWorkGroup,
  seedWorkGroupMembership,
} from "../factories";
import { seedBrandContract } from "../factories/brand-commitments";
import { seedCreativePiece } from "../factories/creative";
import { outcome } from "../helpers/locks";
import { requestedNotices } from "../helpers/records";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);

const now = new Date("2026-09-13T15:00:00Z");
const actor = (personId: string) => ({ personId, ip: "127.0.0.1" });
async function fixture() {
  const termId = await seedTerm("2026-2");
  const committeeId = await seedCommittee("marcas-uno", "Comité de pruebas");
  const otherCommitteeId = await seedCommittee("marcas-dos", "Otro comité");
  const marketingId = await seedMember("mercadeo-rp@eafit.edu.co");
  const liaisonId = await seedMember("rp-prueba@eafit.edu.co");
  const outsider = await seedMember("otra-rp@eafit.edu.co");
  await seedCommitteeMembership(marketingId, committeeId, termId, "MERCADEO");
  const liaisonMembershipId = await seedCommitteeMembership(
    liaisonId,
    committeeId,
    termId,
    "RELACIONES_PUBLICAS",
  );
  await seedCommitteeMembership(outsider, otherCommitteeId, termId, "RELACIONES_PUBLICAS");
  const brief = {
    id: createId(),
    committeeId,
    brand: "Marca ficticia",
    agreementRef: "Acta de prueba",
    signedOn: "2026-09-12",
    dueOn: "2026-09-15",
    title: "Dos afiches",
    channel: "Cartelera",
    marketingId,
    liaisonId,
    requirements: "Mencionar a la marca",
    freeRein: false,
  };
  return { termId, brief, otherCommitteeId, liaisonMembershipId, marketingId, liaisonId, outsider };
}

it("Mercadeo y RP coordinan la entrega, incluidos ajustes, historial, avisos y auditoría", async () => {
  const { brief, marketingId, liaisonId, outsider, liaisonMembershipId } = await fixture();
  const options = await brandFormFor(marketingId, brief.committeeId, now);
  expect(options?.liaisons.map((row) => row.id)).toEqual([liaisonId]);
  expect(await brandFormFor(liaisonId, brief.committeeId, now)).toBeNull();
  await expect(createBrandCommitmentAs(actor(liaisonId), brief, now)).rejects.toThrow(t("T-5573"));
  await expect(
    createBrandCommitmentAs(actor(marketingId), { ...brief, liaisonId: outsider }, now),
  ).rejects.toThrow(t("T-5576"));
  const id = await createBrandCommitmentAs(actor(marketingId), brief, now);
  expect((await listBrandCommitments(outsider, now))?.rows).toHaveLength(0);
  expect(await getBrandCommitment(outsider, id, now)).toBeNull();
  const step = (who: string, revision: number, kind: string, extra: Record<string, string> = {}) =>
    updateBrandCommitmentAs(actor(who), { id, revision, kind, ...extra }, now);
  await expect(step(outsider, 0, "NOTE", { body: "Otra" })).rejects.toThrow(t("T-5573"));
  await expect(step(liaisonId, 0, "START")).rejects.toThrow(t("T-5573"));
  const race = await Promise.allSettled([
    step(marketingId, 0, "START"),
    step(marketingId, 0, "START"),
  ]);
  expect(race.map(outcome).sort()).toEqual(["ok", t("T-5579")].sort());
  await expect(step(marketingId, 0, "START")).rejects.toThrow(t("T-5579"));
  await step(marketingId, 1, "DELIVER", { evidenceUrl: "https://example.test/uno" });
  await expect(step(marketingId, 2, "CONFIRM")).rejects.toThrow(t("T-5573"));
  await step(liaisonId, 2, "REQUEST_CHANGES", { body: "Cambiar el formato" });
  await step(marketingId, 3, "DELIVER", { evidenceUrl: "https://example.test/dos" });
  await step(liaisonId, 4, "CONFIRM");
  const detail = await getBrandCommitment(liaisonId, id, now);
  expect(detail?.status).toBe("CONFIRMED");
  expect(detail?.history.map((row) => row.kind)).toEqual([
    "CONFIRM",
    "DELIVER",
    "REQUEST_CHANGES",
    "DELIVER",
    "START",
  ]);
  expect(detail?.history[3]?.evidenceUrl).toBe("https://example.test/uno");
  const audit = await getDb().select().from(auditLog).where(eq(auditLog.entityId, id));
  expect(audit).toHaveLength(6);
  expect(audit.every((entry) => entry.ip === "127.0.0.1")).toBe(true);
  const notices = await requestedNotices();
  expect(new Set(notices.map((item) => item.dedupeKey))).toEqual(
    new Set([0, 1, 2, 3, 4, 5].map((revision) => `brand:${id}:${revision}`)),
  );
  expect(notices.find((item) => item.dedupeKey === `brand:${id}:0`)?.recipients).toEqual([
    { personId: liaisonId },
  ]);
  await getDb()
    .update(committeeRoleAssignment)
    .set({ endedAt: now })
    .where(eq(committeeRoleAssignment.membershipId, liaisonMembershipId));
  expect(await getBrandCommitment(liaisonId, id, now)).toBeNull();
  await expect(step(liaisonId, 5, "NOTE", { body: "Después del relevo" })).rejects.toThrow(
    t("T-5573"),
  );
});

it("CCM y VP supervisan sin producir o confirmar por el comité, con suplencia efectiva de la Presidencia", async () => {
  const { termId, brief, marketingId } = await fixture();
  const id = await createBrandCommitmentAs(actor(marketingId), brief, now);
  const ccm = await seedMember("ccm-rp@eafit.edu.co");
  const president = await seedMember("pres-rp@eafit.edu.co");
  const vp = await seedMember("vp-rp@eafit.edu.co");
  const communications = await seedMember("vp-com-rp@eafit.edu.co");
  expect(await canAccessBrandCommitments(ccm, now)).toBe(false);
  const groupId = await seedWorkGroup(termId, "CCM de prueba", {
    kind: "WORK_COMMITTEE",
    code: "CCM",
  });
  await seedWorkGroupMembership(groupId, ccm);
  await seedAppointment(president, termId, "PRESIDENT");
  expect(await canAccessBrandCommitments(president, now)).toBe(true);
  await seedAppointment(vp, termId, "VP_PUBLIC_RELATIONS");
  await seedAppointment(communications, termId, "VP_COMMUNICATIONS");
  expect(await canAccessBrandCommitments(president, now)).toBe(false);
  for (const reviewer of [ccm, vp, communications]) {
    expect((await getBrandCommitment(reviewer, id, now))?.allowed).toEqual({ NOTE: "PENDING" });
    await expect(
      updateBrandCommitmentAs(actor(reviewer), { id, revision: 0, kind: "START" }, now),
    ).rejects.toThrow(t("T-5573"));
  }
  await updateBrandCommitmentAs(
    actor(ccm),
    { id, revision: 0, kind: "NOTE", body: "Revisar el plazo" },
    now,
  );
  expect((await getBrandCommitment(marketingId, id, now))?.history[0]?.authorId).toBe(ccm);
  expect(await getBrandCommitment(marketingId, id, new Date("2027-03-10T15:00:00Z"))).toBeNull();
});

it("el contrato debe estar firmado y la pieza aprobada y publicada, ambos del mismo comité", async () => {
  const { brief, otherCommitteeId, marketingId } = await fixture();
  const file = { name: "expediente.pdf", digest: "a".repeat(64) };
  const contractId = createId();
  await seedBrandContract({
    id: contractId,
    committeeId: brief.committeeId,
    title: "Contrato de marca",
    supplier: "Empresa de prueba",
    amount: 100,
    files: { contract: file, coordinator: file, legal: file },
  });
  const request = {
    ...brief,
    contractId,
    agreementRef: undefined,
    signedOn: undefined,
    freeRein: true,
    requirements: "",
  };
  await expect(createBrandCommitmentAs(actor(marketingId), request, now)).rejects.toThrow(
    t("T-5574"),
  );
  await getDb()
    .update(financeContract)
    .set({ status: "APPROVED", decidedAt: now, decidedSeat: "VP_FINANCE" })
    .where(eq(financeContract.id, contractId));
  const id = await createBrandCommitmentAs(actor(marketingId), request, now);
  await updateBrandCommitmentAs(actor(marketingId), { id, revision: 0, kind: "START" }, now);
  async function piece(committeeId: string, published: boolean) {
    const id = createId();
    await seedCreativePiece({
      id,
      committeeId,
      title: "Prueba de cartel",
      fileName: "imagen.png",
      digest: "a".repeat(64),
      status: "APPROVED",
      decidedAt: now,
      decidedAs: "HOLDER",
      publishedAt: published ? now : null,
    });
    return id;
  }
  const deliver = (creativeId: string) =>
    updateBrandCommitmentAs(
      actor(marketingId),
      { id, revision: 1, kind: "DELIVER", creativeId },
      now,
    );
  await expect(deliver(await piece(otherCommitteeId, true))).rejects.toThrow(t("T-5578"));
  await expect(deliver(await piece(brief.committeeId, false))).rejects.toThrow(t("T-5578"));
  await deliver(await piece(brief.committeeId, true));
  const detail = await getBrandCommitment(marketingId, id, now);
  expect(detail?.contract).toBe("Contrato de marca");
  expect(detail?.history[0]?.piece).toBe("Prueba de cartel");
  expect(detail).not.toHaveProperty("files");
});
