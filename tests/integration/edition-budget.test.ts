import { createId } from "@paralleldrive/cuid2";
import { afterAll, beforeEach, expect, it } from "vitest";
import { closeDb } from "@/db/client";
import {
  authorizeEditionBudgetAs,
  decideEditionRequestAs,
  editionBudgetsFor,
  payEditionPurchaseAs,
  proposeEditionBudgetAs,
  requestEditionPurchaseAs,
} from "@/modules/finance";
import {
  seedAppointment,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedMember,
  seedPermission,
  seedTerm,
} from "../factories";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);
const now = new Date("2026-09-10T17:00:00Z");
const day = "2026-09-10";
async function setup() {
  const term = await seedTerm("2026-2");
  const director = { personId: await seedMember("director@junta.example"), ip: null };
  const vp = { personId: await seedMember("vp@junta.example"), ip: null };
  const admin = { personId: await seedMember("admin@junta.example"), ip: null };
  const one = await seedEdition(await seedEvent("inventiva", "Inventiva"), "anual", "Edición A");
  const two = await seedEdition(await seedEvent("dias-eafit", "DÍAS"), "anual", "Edición B");
  await seedMacroeventDirector(director.personId, term, one, "FINANZAS");
  await seedMacroeventDirector(director.personId, term, two, "MERCADEO");
  await seedPermission(admin.personId, "ADMIN");
  await seedAppointment(vp.personId, term, "VP_FINANCE");
  return { director, vp, admin, one, two };
}
it("solo Finanzas de la edición pide el presupuesto y una compra, con apertura doble y un solo pago", async () => {
  const { director, vp, admin, one, two } = await setup();
  const input = {
    id: createId(),
    editionId: one,
    lines: [{ name: "Escenario", amount: "100.20" }],
  };
  await expect(
    proposeEditionBudgetAs(director, { ...input, editionId: two }, now),
  ).rejects.toThrow();
  await proposeEditionBudgetAs(director, input, now);
  await expect(
    proposeEditionBudgetAs(director, { ...input, id: createId() }, now),
  ).rejects.toThrow();
  const approve = { decision: "APPROVED" as const };
  await expect(decideEditionRequestAs(admin, "budget", input.id, approve, now)).rejects.toThrow();
  await decideEditionRequestAs(vp, "budget", input.id, approve, now);
  const buy = {
    id: createId(),
    budgetId: input.id,
    amount: "95.01",
    line: "Escenario",
    title: "Transporte",
    prerequest: "Septiembre 12",
  };
  await expect(requestEditionPurchaseAs(director, buy, now)).rejects.toThrow();
  await expect(authorizeEditionBudgetAs(director, input.id, day, now)).rejects.toThrow();
  await authorizeEditionBudgetAs(admin, input.id, day, now);
  await requestEditionPurchaseAs(director, buy, now);
  const bigger = { ...buy, id: createId(), amount: "5.20" };
  await requestEditionPurchaseAs(director, bigger, now);
  await decideEditionRequestAs(vp, "purchase", buy.id, approve, now);
  await expect(decideEditionRequestAs(vp, "purchase", bigger.id, approve, now)).rejects.toThrow();
  const summary = async () => (await editionBudgetsFor(director.personId, one, now))[0]?.lines[0];
  expect(await summary()).toMatchObject({ available: 519, committed: 9501, paid: 0 });
  await payEditionPurchaseAs(director, buy.id, day, now);
  await expect(payEditionPurchaseAs(director, buy.id, day, now)).rejects.toThrow();
  expect(await summary()).toMatchObject({ available: 519, committed: 0, paid: 9501 });
});
