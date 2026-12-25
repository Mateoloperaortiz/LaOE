import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { capCompanion, followUpEntry } from "@/modules/permanence/schema";
import { tList } from "@/shared/copy";
import { seedAppointment, seedCommittee, seedWorkGroupMembership } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson, workCommitteeId } from "./identities";

// La bitácora del CAP (ADR-197): la Presidencia asigna el acompañante de un comité, escribe el plan
// del mes y cambia las preguntas de la nota de reunión. El miembro de pruebas es Presidencia y está
// en el CAP solo durante la prueba.

const stamp = randomBytes(3).toString("hex");

test.describe("la Presidencia", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("asigna el acompañante, escribe el plan del mes y cambia las preguntas de la reunión", async ({
    page,
  }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    await seedAppointment(member.id, current.id, "PRESIDENT");
    await seedWorkGroupMembership(await workCommitteeId("CAP"), member.id);
    const name = `Comité Bitácora ${stamp}`;
    const committeeId = await seedCommittee(`e2e-bitacora-${stamp}`, name);

    const [title, , , assign, templates, , back] = tList("T-5130");
    const [, companion] = tList("T-5131");
    await page.goto("/admin/cap");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.getByLabel(`${companion}: ${name}`, { exact: true }).selectOption(member.id);
    await page
      .getByRole("row", { name: new RegExp(name) })
      .getByRole("button", { name: assign, exact: true })
      .click();
    await expect(page.getByText(tList("T-4302")[0], { exact: true })).toBeVisible();
    await expectNoViolations(page);

    await page.getByRole("link", { name: name, exact: true }).click();
    const [firstQuestion] = tList("T-5124");
    const [, savePlan] = tList("T-5132");
    await page
      .getByLabel(firstQuestion, { exact: true })
      .fill("Cerrar la convocatoria del semestre");
    await page.getByRole("button", { name: savePlan, exact: true }).click();
    await expect(page.getByText("Cerrar la convocatoria del semestre").last()).toBeVisible();
    await expectNoViolations(page);
    const [plan] = await getDb()
      .select()
      .from(followUpEntry)
      .where(eq(followUpEntry.committeeId, committeeId));
    const [assigned] = await getDb()
      .select()
      .from(capCompanion)
      .where(eq(capCompanion.committeeId, committeeId));
    expect(plan).toMatchObject({ kind: "CAP_PLAN", authorId: member.id });
    expect(assigned?.personId).toBe(member.id);

    await page.getByRole("link", { name: back, exact: true }).click();
    await page.getByRole("link", { name: templates, exact: true }).click();
    const formats = tList("T-5123");
    const [, , onePerLine, saveQuestions] = tList("T-5134");
    await page
      .getByLabel(`${formats[1]}: ${onePerLine}`, { exact: true })
      .fill("¿Qué avanzó la mesa?\n¿Qué hay que reconocer?");
    await page.getByRole("button", { name: saveQuestions, exact: true }).nth(1).click();
    await expect(page.getByText(tList("T-4302")[0], { exact: true })).toBeVisible();
    await expectNoViolations(page);

    await page.goto(`/admin/cap/e2e-bitacora-${stamp}`);
    await expect(page.getByLabel("¿Qué avanzó la mesa?", { exact: true })).toBeVisible();
  });
});
