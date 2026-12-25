import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { seedConsent, seedMember, seedMembership, seedPerson } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm } from "./identities";
import { activateAs } from "./sessions";

// Padrinos (ADR-185): ADMIN le asigna a un nuevo del semestre un egresado con acceso (ADR-184), y el
// egresado ve a su ahijado en Mi OE.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const stamp = randomBytes(4).toString("hex");
const [, , mentee, mentor] = tList("T-5017");
const [title, , , yourMentees, alumnus] = tList("T-5016");
let alumnusId: string;

test.beforeEach(async () => {
  const current = await currentTerm();
  await seedMember(`e2e-ahijada-${stamp}@eafit.edu.co`, {
    firstName: "Ahijada",
    lastName: `Sintética ${stamp}`,
    source: "E2E",
  });
  alumnusId = await seedPerson(`e2e-padrino-${stamp}@eafit.edu.co`, {
    firstName: "Padrino",
    lastName: `Egresado ${stamp}`,
    stage: "ALUMNI",
    source: "E2E",
  });
  await seedMembership(alumnusId, current.id, "INACTIVE", { endReason: "GRADUATION" });
  await seedConsent(alumnusId);
});

test("ADMIN asigna un egresado como padrino y el egresado ve a su ahijada", async ({
  page,
  browser,
}) => {
  await page.goto("/admin/personas/padrinos?nuevo=1");
  const panel = page.getByRole("dialog");
  await panel
    .getByLabel(mentee, { exact: true })
    .selectOption({ label: `Ahijada Sintética ${stamp}` });
  await panel
    .getByLabel(mentor, { exact: true })
    .selectOption({ label: `Padrino Egresado ${stamp} · ${alumnus}` });
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await expect(page.getByRole("cell", { name: `Ahijada Sintética ${stamp}` })).toBeVisible();

  const alumnusPage = await activateAs(browser, alumnusId);
  await expect(alumnusPage).toHaveURL(/\/app\/egresados$/);

  await alumnusPage.goto("/app/padrinos");
  await expect(alumnusPage.getByRole("heading", { level: 1 })).toHaveText(title);
  const list = alumnusPage.getByRole("region", { name: yourMentees });
  await expect(list.getByText(`Ahijada Sintética ${stamp}`)).toBeVisible();
  await expectNoViolations(alumnusPage);
});
