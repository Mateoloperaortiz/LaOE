import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sanction } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import {
  seedAppointment,
  seedCommittee,
  seedCommitteeMembership,
  seedMember,
  seedSanction,
} from "../factories";
import { expectNoViolations } from "./axe";
import { E2E_CALENDAR } from "./calendar";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// Las sanciones las registra y las anula quien decide por la VP de Gestión Humana, desde «Faltas»
// (ADR-196); la Persona 360 solo las muestra. El miembro de pruebas es VP de GH solo durante la
// prueba.

const stamp = randomBytes(3).toString("hex");
const CAUSE = "e2e-Incumplió un compromiso con un aliado y presentó descargos por escrito";
const REASON = "e2e-La junta revisó los descargos y levantó la sanción";

async function seedSanctionable() {
  const current = await currentTerm();
  const committeeId = await seedCommittee(`e2e-faltas-${stamp}`, `Comité Faltas ${stamp}`);
  const target = await seedMember(`e2e-sancionable-${stamp}@eafit.edu.co`, {
    firstName: "Persona",
    lastName: `Sancionable ${stamp}`,
    source: "E2E",
  });
  await seedCommitteeMembership(target, committeeId, current.id);
  return { termId: current.id, target, name: `Persona Sancionable ${stamp}` };
}

test.describe("la VP de Gestión Humana", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("registra una falta grave en «Faltas» y después la anula con su motivo", async ({
    page,
  }) => {
    const scenario = await seedSanctionable();
    const member = await memberPerson();
    await seedAppointment(member.id, scenario.termId, "VP_GH");

    const [recordLabel, revokeLabel] = tList("T-2232");
    const [personField] = tList("T-5098");
    const [kindField, causeField, , dateField] = tList("T-2230");
    const today = E2E_CALENDAR.day;

    await page.goto("/admin/faltas");
    await page.getByRole("link", { name: recordLabel, exact: true }).click();
    await page.getByLabel(personField, { exact: true }).selectOption(scenario.target);
    await page.getByLabel(kindField, { exact: true }).selectOption("MAJOR");
    await page.getByLabel(causeField, { exact: true }).fill(CAUSE);
    await page.getByLabel(dateField, { exact: true }).fill(today);
    await page.getByRole("button", { name: recordLabel, exact: true }).click();
    await expect(page.getByRole("main").getByText(t("T-4302"))).toBeVisible();

    // Lo que registra la VP de GH queda avalado de una vez, a su nombre y por su cargo.
    const [recorded] = await getDb()
      .select()
      .from(sanction)
      .where(eq(sanction.personId, scenario.target));
    expect(recorded).toMatchObject({
      kind: "MAJOR",
      cause: CAUSE,
      occurredOn: today,
      committeeId: null,
      status: "APPROVED",
      issuedById: member.id,
      decidedById: member.id,
      decidedAs: "HOLDER",
      revokedAt: null,
    });

    await page.getByRole("link", { name: scenario.name }).click();
    await expectNoViolations(page);
    await page.getByLabel(t("T-2240"), { exact: true }).fill(REASON);
    await page.getByRole("button", { name: revokeLabel, exact: true }).click();
    await expect(page.getByRole("main").getByText(t("T-4302"))).toBeVisible();

    const [revoked] = await getDb()
      .select()
      .from(sanction)
      .where(eq(sanction.personId, scenario.target));
    expect(revoked).toMatchObject({
      id: recorded?.id,
      revokedById: member.id,
      revokeReason: REASON,
    });
    expect(revoked?.revokedAt).toBeInstanceOf(Date);
  });
});

test.describe("ADMIN", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("ve las sanciones en la Persona 360 sin poder registrarlas ni anularlas", async ({
    page,
  }) => {
    const scenario = await seedSanctionable();
    await seedSanction(scenario.target, scenario.termId, "MAJOR", {
      occurredOn: E2E_CALENDAR.day,
      cause: CAUSE,
    });

    await page.goto(`/admin/personas/${scenario.target}?pestana=membresia`);
    await expect(page.getByText(CAUSE)).toBeVisible();
    await expect(page.getByText(t("T-5100"), { exact: true })).toBeVisible();
    for (const name of tList("T-2232")) {
      await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
    }
  });
});
