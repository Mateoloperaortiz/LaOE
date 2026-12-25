import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { inventoryItem } from "@/modules/inventory/schema";
import { t } from "@/shared/copy";
import { seedAppointment, seedCommittee, seedCommitteeMembership, seedMember } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// La Operación de la VP administrativa (ADR-150, ADR-191): el miembro de pruebas es VP solo durante
// la prueba. Entra a la Operación derecho al inventario, sin Personas, crea un material, imprime
// sus etiquetas y habilita el permiso de reservar de una dirección logística.

test.use({ storageState: "tests/e2e/.auth/member.json" });

const stamp = randomBytes(3).toString("hex");

test.beforeEach(async () => {
  const member = await memberPerson();
  const current = await currentTerm();
  await seedAppointment(member.id, current.id, "VP_ADMIN");
});

test("la VP crea un material, ve sus etiquetas y no entra a Personas", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/inventario$/);
  await expect(page.getByRole("heading", { level: 1, name: t("T-4303") })).toBeVisible();
  await expect(page.locator('a[href="/admin/personas"]')).toHaveCount(0);

  await page
    .getByRole("link", { name: t("T-4333"), exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/nuevo=1/);
  const name = `Parlante sintético ${stamp}`;
  await page.getByLabel(t("T-4334"), { exact: true }).fill(name);
  await page.getByLabel(t("T-4310"), { exact: true }).fill("2");
  await page.getByLabel(t("T-4311"), { exact: true }).fill("Bodega sintética");
  await page.getByLabel(t("T-4312"), { exact: true }).fill("Caja E2E");
  await page.getByRole("button", { name: t("T-4338"), exact: true }).click();
  await expect(page.getByText(t("T-4302"), { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByRole("link", { name })).toBeVisible();
  await expectNoViolations(page);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });

  const [item] = await getDb().select().from(inventoryItem).where(eq(inventoryItem.name, name));
  if (!item) throw new Error("No se guardó el material desde el formulario");
  await page.getByRole("link", { name: t("T-4404"), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/inventario/etiquetas\\?material=${item.id}`));
  await expect(page.getByRole("main").getByRole("img")).toHaveCount(2);
  const src = await page.getByRole("main").getByRole("img").first().getAttribute("src");
  if (!src) throw new Error("Falta la etiqueta");
  const tag = await page.request.get(src);
  expect(tag.status()).toBe(200);
  expect(tag.headers()["content-type"]).toContain("image/svg+xml");
  await expectNoViolations(page);

  await page.goto("/admin/personas");
  await expect(page).not.toHaveURL(/\/admin\/personas$/);
});

test("al cerrar el panel de detalle en pantalla angosta el foco vuelve a quien lo abrió", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/admin/inventario");
  const opener = page.getByRole("link", { name: t("T-4333"), exact: true });
  await opener.click();
  const panel = page.getByRole("dialog", { name: t("T-4333") });
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();
});

test("la VP habilita y quita el permiso de reservar de una dirección logística", async ({
  page,
}) => {
  const current = await currentTerm();
  const director = await seedMember(`e2e-logistica-${stamp}@eafit.edu.co`, {
    firstName: "Logística",
    lastName: `Sintética ${stamp}`,
    source: "E2E",
  });
  const committee = await seedCommittee(
    `e2e-inventario-${stamp}`,
    `Comité del inventario ${stamp}`,
  );
  await seedCommitteeMembership(director, committee, current.id, "LOGISTICA");

  await page.goto("/admin/inventario/logistica");
  const permissions = page.getByRole("table", { name: t("T-4343") });
  const row = permissions.getByRole("row").filter({ hasText: `Logística Sintética ${stamp}` });
  await expect(row.getByText(t("T-4360"), { exact: true })).toBeVisible();
  await row.getByRole("button", { name: new RegExp(`^${t("T-4344")}`) }).click();
  await expect(page.getByText(t("T-4302"), { exact: true })).toBeVisible();
  await expect(row.getByText(t("T-4359"), { exact: true })).toBeVisible();
  await expectNoViolations(page);
  await row.getByRole("button", { name: new RegExp(`^${t("T-4345")}`) }).click();
  await expect(row.getByText(t("T-4360"), { exact: true })).toBeVisible();
});
