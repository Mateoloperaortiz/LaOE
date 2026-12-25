import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  assignFinanceCompanionAs,
  getQuoteAccess,
  getQuoteBoard,
  getSupplierNotes,
  recordSupplierNoteAs,
  reviewQuoteAs,
  sendQuoteAs,
} from "@/modules/finance";
import {
  budgetApproval,
  budgetExpense,
  eventApproval,
  financeQuote,
  financeQuoteReview,
} from "@/modules/finance/schema";
import { workGroupMembership } from "@/modules/permanence/schema";
import { auditLog } from "@/modules/system/schema";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedTerm,
  seedWorkGroup,
  seedWorkGroupMembership,
} from "../factories";
import { seedQuoteScope } from "../factories/finance-quotes";
import { rejectionsOf } from "../helpers/locks";
import { truncateAll } from "./db";

const noGrants = { isAdmin: false, ledCommitteeIds: [] };
const workspace = async (personId: string, committeeId = "", sourceId = "") => {
  const access = await getQuoteAccess(personId, noGrants);
  if (!access) return null;
  return {
    access,
    ...(await getQuoteBoard(access, committeeId)),
    ...(await getSupplierNotes(access, sourceId)),
  };
};
const actor = async (name: string) => ({
  personId: await seedMember(`prueba.cotizacion.${name}@eafit.edu.co`),
  ip: null,
});

async function organization(slug: string, termId: string) {
  const committeeId = await seedCommittee(slug, slug.toUpperCase());
  const finance = await actor(slug);
  await seedCommitteeMembership(finance.personId, committeeId, termId, "FINANCIERO");
  const scope = await seedQuoteScope(committeeId);
  const data = {
    committeeId,
    ...scope,
    requestId: createId(),
    supplier: "Música sintética",
    amount: 700.25,
    concept: "Sonido",
    supportUrl: "https://synthetic.sharepoint.com/sites/test/quote.pdf?e=private",
  };
  return { finance, data };
}
async function setup() {
  const termId = await seedTerm();
  const one = await organization("unocomite", termId);
  const other = await organization("otrocomite", termId);
  const vp = await actor("vp");
  const caf = await actor("caf");
  const outsider = await actor("otro");
  await seedAppointment(vp.personId, termId, "VP_FINANCE");
  const groupId = await seedWorkGroup(termId, "Grupo sintético", {
    kind: "WORK_COMMITTEE",
    code: "CAF",
  });
  const membershipId = await seedWorkGroupMembership(groupId, caf.personId);
  const review = {
    quoteId: one.data.requestId,
    committeeId: one.data.committeeId,
    feedback: "REVIEWED" as const,
    note: "Los valores coinciden.",
  };
  return { one, other, vp, caf, outsider, review, membershipId };
}
describe("cotizaciones por evento y rubro (ADR-220)", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());
  it("mantiene el histórico de correcciones, las dos revisiones y deja intactos los avales y pagos", async () => {
    const { one, caf, vp, review } = await setup();
    await assignFinanceCompanionAs(vp, one.data.committeeId, caf.personId);
    await sendQuoteAs(one.finance, one.data, noGrants);
    await reviewQuoteAs(caf, { ...review, feedback: "CHANGES", note: "Falta el transporte." });
    expect((await workspace(one.finance.personId))?.quotes[0]?.state).toBe("CHANGES");
    const replacement = await sendQuoteAs(
      one.finance,
      { ...one.data, requestId: createId(), previousId: review.quoteId, amount: 901.17 },
      noGrants,
    );
    await expect(reviewQuoteAs(vp, review)).rejects.toThrow(t("T-5681"));
    await reviewQuoteAs(caf, { ...review, quoteId: replacement.id });
    await reviewQuoteAs(vp, { ...review, quoteId: replacement.id });
    const result = await workspace(one.finance.personId);
    expect(result?.quotes).toHaveLength(1);
    expect(result?.quotes[0]).toMatchObject({
      version: 2,
      amount: 901.17,
      state: "REVIEWED",
      history: [{ amount: 700.25, reviews: [{ feedback: "CHANGES" }] }],
    });
    expect(await getDb().select().from(budgetApproval)).toHaveLength(0);
    expect(await getDb().select().from(budgetExpense)).toHaveLength(0);
    expect(
      (await getDb().select().from(eventApproval)).every((row) => row.status === "PENDING"),
    ).toBe(true);
    expect(JSON.stringify(await getDb().select().from(auditLog))).not.toContain("e=private");
  });
  it("aísla comités, rubros y soportes y retira acceso al salir del CAF", async () => {
    const { one, other, caf, vp, outsider, review, membershipId } = await setup();
    await expect(sendQuoteAs(other.finance, one.data, noGrants)).rejects.toThrow(t("T-032"));
    await expect(
      sendQuoteAs(one.finance, { ...one.data, lineId: other.data.lineId }, noGrants),
    ).rejects.toThrow(t("T-032"));
    await expect(
      sendQuoteAs(one.finance, { ...one.data, eventId: other.data.eventId }, noGrants),
    ).rejects.toThrow(t("T-5674"));
    await expect(
      sendQuoteAs(one.finance, { ...one.data, supportUrl: "https://example.invalid/x" }, noGrants),
    ).rejects.toThrow(t("T-5673"));
    await expect(
      sendQuoteAs(one.finance, { ...one.data, amount: 0 }, noGrants),
    ).rejects.toMatchObject({ issues: [{ path: ["amount"] }] });
    await sendQuoteAs(one.finance, one.data, noGrants);
    await sendQuoteAs(other.finance, other.data, noGrants);
    expect(await workspace(outsider.personId)).toBeNull();
    expect((await workspace(caf.personId))?.quotes).toHaveLength(0);
    expect((await workspace(one.finance.personId, other.data.committeeId))?.quotes).toHaveLength(0);
    expect((await workspace(one.finance.personId, "", other.data.requestId))?.supplier).toBe("");
    await expect(assignFinanceCompanionAs(caf, one.data.committeeId, caf.personId)).rejects.toThrow(
      t("T-032"),
    );
    await expect(
      assignFinanceCompanionAs(vp, one.data.committeeId, outsider.personId),
    ).rejects.toThrow(t("T-5696"));
    await assignFinanceCompanionAs(vp, one.data.committeeId, caf.personId);
    expect((await workspace(caf.personId))?.quotes).toHaveLength(1);
    await expect(reviewQuoteAs(caf, { ...review, quoteId: other.data.requestId })).rejects.toThrow(
      t("T-5681"),
    );
    await expect(reviewQuoteAs(one.finance, review)).rejects.toThrow(t("T-5706"));
    await getDb()
      .update(workGroupMembership)
      .set({ leftAt: new Date() })
      .where(eq(workGroupMembership.id, membershipId));
    await expect(reviewQuoteAs(caf, review)).rejects.toThrow(t("T-5706"));
    expect(await workspace(caf.personId)).toBeNull();
    expect(await getDb().select().from(financeQuoteReview)).toHaveLength(0);
  });
  it("evita dos revisiones por cargo, autorrevisión y dos correcciones de una versión", async () => {
    const { one, caf, vp, review } = await setup();
    await assignFinanceCompanionAs(vp, one.data.committeeId, caf.personId);
    await sendQuoteAs(one.finance, one.data, noGrants);
    const reviews = await Promise.allSettled([
      reviewQuoteAs(caf, review),
      reviewQuoteAs(caf, review),
    ]);
    expect(rejectionsOf(reviews)).toEqual([new DomainError(t("T-5681"))]);
    const submit = () =>
      sendQuoteAs(
        one.finance,
        { ...one.data, previousId: review.quoteId, requestId: createId() },
        noGrants,
      );
    const attempts = await Promise.allSettled([submit(), submit()]);
    expect(rejectionsOf(attempts)).toEqual([new DomainError(t("T-5681"))]);
    expect(await getDb().select().from(financeQuote)).toHaveLength(2);
    const own = await sendQuoteAs(
      vp,
      { ...one.data, requestId: createId() },
      { isAdmin: true, ledCommitteeIds: [] },
    );
    await expect(reviewQuoteAs(vp, { ...review, quoteId: own.id })).rejects.toThrow(t("T-5682"));
  });
  it("comparte orientación del CAF y VP sin revelar los soportes privados", async () => {
    const { one, other, caf, vp } = await setup();
    const note = {
      requestId: createId(),
      service: "Sonido",
      supplier: one.data.supplier,
      occurredOn: "2025-12-01",
      aspect: "DELIVERY" as const,
      experience: "CAUTION" as const,
      note: "La entrega llegó tarde.",
    };
    await expect(recordSupplierNoteAs(one.finance, note)).rejects.toThrow(t("T-032"));
    await expect(recordSupplierNoteAs(vp, { ...note, occurredOn: "2099-01-01" })).rejects.toThrow(
      t("T-5699"),
    );
    await recordSupplierNoteAs(caf, note);
    await recordSupplierNoteAs(vp, {
      ...note,
      requestId: createId(),
      experience: "RECOMMEND",
      note: "Segunda entrega puntual.",
    });
    await sendQuoteAs(one.finance, one.data, noGrants);
    const data = await workspace(other.finance.personId, "", one.data.requestId);
    expect(data?.notes).toHaveLength(2);
    expect(data?.notes[0]?.supplierKey).toBe("musica sintetica");
    expect(data?.supplier).toBe("");
    expect(JSON.stringify(data)).not.toContain("e=private");
  });
});
