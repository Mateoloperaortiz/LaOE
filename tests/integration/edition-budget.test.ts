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
import { boardSeatLabel } from "@/modules/people";
import { t } from "@/shared/copy";
import {
  seedAppointment,
  seedEdition,
  seedEvent,
  seedMacroeventDirector,
  seedMember,
  seedPermission,
  seedTerm,
} from "../factories";
import { actor } from "../factories/actor";
import { truncateAll } from "./db";

beforeEach(truncateAll);
afterAll(closeDb);
const now = new Date("2026-09-10T17:00:00Z");
const day = "2026-09-10";
const wrongState = t("T-6051");
async function setup() {
  const term = await seedTerm("2026-2");
  const director = actor(await seedMember("director@junta.example"));
  const vp = actor(await seedMember("vp@junta.example"));
  const admin = actor(await seedMember("admin@junta.example"));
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
  await expect(proposeEditionBudgetAs(director, { ...input, editionId: two }, now)).rejects.toThrow(
    t("T-032"),
  );
  await proposeEditionBudgetAs(director, input, now);
  await expect(proposeEditionBudgetAs(director, { ...input, id: createId() }, now)).rejects.toThrow(
    wrongState,
  );
  const approval = { decision: "APPROVED" as const };
  await expect(decideEditionRequestAs(admin, "budget", input.id, approval, now)).rejects.toThrow(
    t("T-5088", { cargo: boardSeatLabel("VP_FINANCE") }),
  );
  await decideEditionRequestAs(vp, "budget", input.id, approval, now);
  const purchase = {
    id: createId(),
    budgetId: input.id,
    amount: "95.01",
    line: "Escenario",
    title: "Transporte",
    prerequest: "Septiembre 12",
  };
  await expect(requestEditionPurchaseAs(director, purchase, now)).rejects.toThrow(wrongState);
  await expect(authorizeEditionBudgetAs(director, input.id, day, now)).rejects.toThrow(t("T-032"));
  await authorizeEditionBudgetAs(admin, input.id, day, now);
  await requestEditionPurchaseAs(director, purchase, now);
  const excess = { ...purchase, id: createId(), amount: "5.20" };
  await requestEditionPurchaseAs(director, excess, now);
  await decideEditionRequestAs(vp, "purchase", purchase.id, approval, now);
  await expect(decideEditionRequestAs(vp, "purchase", excess.id, approval, now)).rejects.toThrow(
    t("T-6050"),
  );
  const summary = async () => (await editionBudgetsFor(director.personId, one, now))[0]?.lines[0];
  expect(await summary()).toMatchObject({ available: 519, committed: 9501, paid: 0 });
  await payEditionPurchaseAs(director, purchase.id, day, now);
  await expect(payEditionPurchaseAs(director, purchase.id, day, now)).rejects.toThrow(wrongState);
  expect(await summary()).toMatchObject({ available: 519, committed: 0, paid: 9501 });
});
