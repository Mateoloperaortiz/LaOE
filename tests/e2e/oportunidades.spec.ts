import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { seedOrganization } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { openAs } from "./sessions";

// Oportunidades de los aliados (ADR-186): ADMIN publica una oportunidad de un aliado y un miembro la
// ve en Mi OE con el enlace al sitio del aliado.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const stamp = randomBytes(4).toString("hex");
const ally = `e2e-Aliado ${stamp}`;
const title = `e2e-Práctica ${stamp}`;
const [, , organizationField, kindField, audienceField, titleField, , linkField, , statusField] =
  tList("T-5023");
const [, published] = tList("T-288");
const [, job] = tList("T-5018");
const [members] = tList("T-5022");
const [pageTitle, , , view] = tList("T-5020");

test.beforeEach(async () => {
  await seedOrganization(ally);
});

test("ADMIN publica una oportunidad y un miembro la ve en Mi OE", async ({ page, browser }) => {
  await page.goto("/admin/oportunidades?nuevo=1");
  const panel = page.getByRole("dialog");
  await panel.getByLabel(organizationField, { exact: true }).selectOption({ label: ally });
  await panel.getByLabel(kindField, { exact: true }).selectOption({ label: job });
  await panel.getByLabel(audienceField, { exact: true }).selectOption({ label: members });
  await panel.getByLabel(titleField, { exact: true }).fill(title);
  await panel.getByLabel(linkField, { exact: true }).fill("https://example.com/practica");
  await panel.getByLabel(statusField, { exact: true }).selectOption({ label: published });
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  const memberPage = await openAs(browser, "member");
  await memberPage.goto("/app/oportunidades");
  await expect(memberPage.getByRole("heading", { level: 1 })).toHaveText(pageTitle);
  const card = memberPage.getByRole("article", { name: title });
  await expect(card).toContainText(ally);
  await expect(card.getByRole("link", { name: view })).toHaveAttribute(
    "href",
    "https://example.com/practica",
  );
  await expectNoViolations(memberPage);
});
