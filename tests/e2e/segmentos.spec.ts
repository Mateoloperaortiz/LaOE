import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { membership } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { seedMembership, seedPerson } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { adminPerson, currentTerm, E2E_EMAIL } from "./identities";
import { expireStepUp, passStepUp } from "./stepup";

test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("un segmento se crea con filtros, cuenta personas y su export exige step-up", async ({
  page,
}) => {
  // Alguien que no está activo: el filtro lo tiene que dejar por fuera de la cuenta.
  await seedMembership(
    await seedPerson("e2e-honorario@example.test"),
    (await currentTerm()).id,
    "HONORARY",
  );
  const active = await getDb().$count(membership, eq(membership.status, "ACTIVE"));
  const stamp = Date.now().toString(36);
  await page.goto("/admin/segmentos");
  await page.getByRole("link", { name: t("T-251") }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel(tList("T-468")[0], { exact: true }).fill(`e2e-${stamp}`);
  await panel.getByRole("checkbox", { name: tList("T-381")[0], exact: true }).check();
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(`e2e-${stamp}`) });
  await expect(row.getByRole("cell", { name: String(active), exact: true })).toBeVisible();
  await expectNoViolations(page);
  const href = (await row.getByRole("link", { name: t("T-472") }).getAttribute("href")) ?? "";
  expect(href).toMatch(/^\/api\/export\/personas\?segmento=/);

  await expireStepUp((await adminPerson()).id);
  const blocked = await page.request.get(href, { maxRedirects: 0 });
  expect(blocked.status()).toBe(302);
  expect(blocked.headers().location).toContain("/ingresar/paso");

  await page.goto(`/ingresar/paso?next=${encodeURIComponent(href)}`);
  await passStepUp(page);
  await expect(page).toHaveURL(/\/admin/);
  const csv = await page.request.get(href);
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain(E2E_EMAIL);
});
