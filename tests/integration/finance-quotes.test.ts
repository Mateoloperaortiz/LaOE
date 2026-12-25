import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import {
  assignFinanceCompanionAs,
  getQuoteWorkspace,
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
import { truncateAll } from "./db";

const noGrants = { isAdmin: false, ledCommitteeIds: [] };
const workspace = (personId: string, committeeId = "", sourceId = "") =>
  getQuoteWorkspace(personId, noGrants, {
    view: sourceId ? "proveedores" : "",
    committeeIdOrSlug: committeeId,
    sourceId,
  });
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
  const a = await organization("unocomite", termId);
  const b = await organization("otrocomite", termId);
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
    quoteId: a.data.requestId,
    committeeId: a.data.committeeId,
    feedback: "REVIEWED" as const,
    note: "Los valores coinciden.",
  };
  return { a, b, vp, caf, outsider, review, membershipId };
}
describe("cotizaciones por evento y rubro (ADR-220)", () => {
  beforeEach(truncateAll);
  afterAll(() => closeDb());
  it("mantiene el histórico de correcciones, las dos revisiones y deja intactos los avales y pagos", async () => {
    const { a, caf, vp, review } = await setup();
    await assignFinanceCompanionAs(vp, a.data.committeeId, caf.personId);
    await sendQuoteAs(a.finance, a.data, noGrants);
    await reviewQuoteAs(caf, { ...review, feedback: "CHANGES", note: "Falta el transporte." });
    expect((await workspace(a.finance.personId))?.quotes[0]?.state).toBe("CHANGES");
    const replacement = await sendQuoteAs(
      a.finance,
      { ...a.data, requestId: createId(), previousId: review.quoteId, amount: 901.17 },
      noGrants,
    );
    await expect(reviewQuoteAs(vp, review)).rejects.toThrow(t("T-5681"));
    await reviewQuoteAs(caf, { ...review, quoteId: replacement.id });
    await reviewQuoteAs(vp, { ...review, quoteId: replacement.id });
    const result = await workspace(a.finance.personId);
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
    const { a, b, caf, vp, outsider, review, membershipId } = await setup();
    await expect(sendQuoteAs(b.finance, a.data, noGrants)).rejects.toThrow();
    await expect(
      sendQuoteAs(a.finance, { ...a.data, lineId: b.data.lineId }, noGrants),
    ).rejects.toThrow();
    await expect(
      sendQuoteAs(a.finance, { ...a.data, eventId: b.data.eventId }, noGrants),
    ).rejects.toThrow();
    await expect(
      sendQuoteAs(a.finance, { ...a.data, supportUrl: "https://example.invalid/x" }, noGrants),
    ).rejects.toThrow(t("T-5673"));
    await expect(sendQuoteAs(a.finance, { ...a.data, amount: 0 }, noGrants)).rejects.toThrow();
    await sendQuoteAs(a.finance, a.data, noGrants);
    await sendQuoteAs(b.finance, b.data, noGrants);
    expect(await workspace(outsider.personId)).toBeNull();
    expect((await workspace(caf.personId))?.quotes).toHaveLength(0);
    expect((await workspace(a.finance.personId, b.data.committeeId))?.quotes).toHaveLength(0);
    expect((await workspace(a.finance.personId, "", b.data.requestId))?.supplier).toBe("");
    await expect(assignFinanceCompanionAs(caf, a.data.committeeId, caf.personId)).rejects.toThrow();
    await expect(
      assignFinanceCompanionAs(vp, a.data.committeeId, outsider.personId),
    ).rejects.toThrow();
    await assignFinanceCompanionAs(vp, a.data.committeeId, caf.personId);
    expect((await workspace(caf.personId))?.quotes).toHaveLength(1);
    await expect(reviewQuoteAs(caf, { ...review, quoteId: b.data.requestId })).rejects.toThrow();
    await expect(reviewQuoteAs(a.finance, review)).rejects.toThrow();
    await getDb()
      .update(workGroupMembership)
      .set({ leftAt: new Date() })
      .where(eq(workGroupMembership.id, membershipId));
    await expect(reviewQuoteAs(caf, review)).rejects.toThrow();
    expect(await workspace(caf.personId)).toBeNull();
    expect(await getDb().select().from(financeQuoteReview)).toHaveLength(0);
  });
  it("evita dos revisiones por cargo, autorrevisión y dos correcciones de una versión", async () => {
    const { a, caf, vp, review } = await setup();
    await assignFinanceCompanionAs(vp, a.data.committeeId, caf.personId);
    await sendQuoteAs(a.finance, a.data, noGrants);
    const reviews = await Promise.allSettled([
      reviewQuoteAs(caf, review),
      reviewQuoteAs(caf, review),
    ]);
    expect(reviews.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const submit = () =>
      sendQuoteAs(
        a.finance,
        { ...a.data, previousId: review.quoteId, requestId: createId() },
        noGrants,
      );
    const attempts = await Promise.allSettled([submit(), submit()]);
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await getDb().select().from(financeQuote)).toHaveLength(2);
    const own = await sendQuoteAs(
      vp,
      { ...a.data, requestId: createId() },
      { isAdmin: true, ledCommitteeIds: [] },
    );
    await expect(reviewQuoteAs(vp, { ...review, quoteId: own.id })).rejects.toThrow(t("T-5682"));
  });
  it("comparte orientación del CAF y VP sin revelar los soportes privados", async () => {
    const { a, b, caf, vp } = await setup();
    const note = {
      requestId: createId(),
      service: "Sonido",
      supplier: a.data.supplier,
      occurredOn: "2025-12-01",
      aspect: "DELIVERY" as const,
      experience: "CAUTION" as const,
      note: "La entrega llegó tarde.",
    };
    await expect(recordSupplierNoteAs(a.finance, note)).rejects.toThrow();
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
    await sendQuoteAs(a.finance, a.data, noGrants);
    const data = await workspace(b.finance.personId, "", a.data.requestId);
    expect(data?.notes).toHaveLength(2);
    expect(data?.notes[0]?.supplierKey).toBe("musica sintetica");
    expect(data?.supplier).toBe("");
    expect(JSON.stringify(data)).not.toContain("e=private");
  });
});
