import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { tList } from "@/shared/copy";
import { seedAppointment } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// El directorio institucional (ADR-197): la Presidencia crea una dependencia, suma a una persona
// con su cargo y la publica; en Mi OE se ve con sus funciones y sin su correo. El miembro de
// pruebas es Presidencia solo durante la prueba.

const stamp = randomBytes(3).toString("hex");
const unit = `e2e-Dependencia ${stamp}`;
const email = `e2e-funcionaria-${stamp}@example.org`;

test.describe("la Presidencia", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("arma el directorio y la OE lo ve en Mi OE, sin el correo", async ({ page }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    await seedAppointment(member.id, current.id, "PRESIDENT");

    const [title, , , unitName, createUnit] = tList("T-5142");
    const [name, lastName, emailField, position, add] = tList("T-5144");
    const [duties, , publish, , , , save] = tList("T-5145");
    const done = tList("T-4302")[0];

    await page.goto("/admin/directorio-institucional");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.getByLabel(unitName, { exact: true }).fill(unit);
    await page.getByRole("button", { name: createUnit, exact: true }).click();
    const section = page.getByRole("region", { name: unit });
    await expect(section).toBeVisible();

    await section.getByLabel(name, { exact: true }).fill("Ana");
    await section.getByLabel(lastName, { exact: true }).fill(`Sintética ${stamp}`);
    await section.getByLabel(emailField, { exact: true }).fill(email);
    await section.getByLabel(position, { exact: true }).fill("Coordinadora de grupos");
    await section.getByRole("button", { name: add, exact: true }).click();
    await expect(
      section.getByText(`Ana Sintética ${stamp} · Coordinadora de grupos`),
    ).toBeVisible();

    await section.getByLabel(duties, { exact: true }).fill("Acompaña a los grupos estudiantiles");
    await section.getByLabel(publish, { exact: true }).check();
    await section.getByRole("button", { name: save, exact: true }).click();
    await expect(page.getByText(done, { exact: true })).toBeVisible();
    await expectNoViolations(page);

    await page.goto(`/app/directorio-institucional?q=${stamp}`);
    const inMiOe = page.getByRole("region", { name: unit });
    await expect(inMiOe.getByText(`Ana Sintética ${stamp}`)).toBeVisible();
    await expect(inMiOe.getByText("Acompaña a los grupos estudiantiles")).toBeVisible();
    await expect(page.getByText(email)).toHaveCount(0);
    await expectNoViolations(page);
  });
});
