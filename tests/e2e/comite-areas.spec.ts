import { expect, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { task } from "@/modules/crm/schema";
import { membership } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { seedMember } from "../factories";
import { expectNoViolations } from "./axe";
import { E2E_CALENDAR } from "./calendar";
import { test } from "./fixtures";
import { E2E_LEAVE_EMAIL, personByEmail, seedHomeRole, termByCode } from "./identities";
import { drainEvents } from "./outbox";

// La dirección del comité por áreas (ADR-058): el miembro de pruebas recibe un cargo de dirección por
// SQL en su comité base y entra al admin recortado a las pestañas de sus capacidades. La base por
// escenario vuelve a la línea base antes de cada caso.
test.use({ storageState: "tests/e2e/.auth/member.json" });

const NEW_EMAIL = "e2e-director-nuevo@eafit.edu.co";
const [people, activities, communication, allies, finances] = tList("T-2174");

/**
 * Da al miembro de pruebas un cargo en su comité base y siembra una persona activa sin comités. La
 * dirección entra al Panorama, con el bloque de su comité, y de ahí a su comité (ADR-169).
 */
async function enterAsDirector(page: Page, roleCode: string, coDirector = false): Promise<void> {
  const {
    home: { slug },
  } = await seedHomeRole(roleCode, coDirector);
  await seedMember(NEW_EMAIL, {
    firstName: "Director",
    lastName: "Nuevo",
    source: "E2E",
  });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-4929"));
  await page.locator(`.panorama a[href="/admin/comites/${slug}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/admin/comites/${slug}$`));
}

test("Gestión Humana ve solo Personas, agrega un miembro y pide un retiro a GH", async ({
  page,
}) => {
  await enterAsDirector(page, "GESTION_HUMANA");
  await expect(page.getByText(tList("T-651")[0])).toBeVisible();
  const nav = page.locator(".admin-sidebar nav");
  await expect(nav.locator("a:not(.admin-pinned a)")).toHaveCount(5);
  // La paleta es de todos los roles, con su alcance (ADR-190): la dirección no ve correos.
  await expect(page.getByRole("button", { name: t("T-299") })).toHaveCount(1);
  const search = await page.request.get("/api/admin/buscar?q=Licencia");
  expect(search.status()).toBe(200);
  expect(await search.text()).not.toContain("@");
  const tabs = page.getByRole("navigation", { name: t("T-1502") });
  await expect(tabs.getByRole("link", { name: people })).toBeVisible();
  await expect(tabs.getByRole("link", { name: activities })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: t("T-2145") })).toBeVisible();
  await expect(page.getByText(t("T-2154"))).toBeVisible();
  await expect(page.locator("main")).not.toContainText("@eafit.edu.co");
  await expectNoViolations(page);

  await page.getByRole("link", { name: t("T-2147") }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel(t("T-2148")).fill("Director Nuevo");
  await panel.getByRole("button", { name: t("T-2149") }).click();
  await expect(panel.getByText("Director Nuevo")).toBeVisible();
  await panel.getByRole("button", { name: t("T-2147") }).click();
  await expect(page.getByText(t("T-2161", { nombre: "Director Nuevo" }))).toBeVisible();
  await expect(page.getByRole("row", { name: /Director Nuevo/ })).toBeVisible();

  await page
    .getByRole("row", { name: /Licencia E2E/ })
    .getByRole("link", { name: t("T-2155") })
    .click();
  await panel.getByLabel(t("T-2158")).fill("e2e: no volvió a las reuniones");
  await panel.getByRole("button", { name: t("T-2159") }).click();
  await expect(page.getByText(t("T-2160"))).toBeVisible();
  await drainEvents();
  const leaver = await personByEmail(E2E_LEAVE_EMAIL);
  const tasks = await getDb().select().from(task).where(eq(task.personId, leaver.id));
  expect(tasks.map((row) => [row.kind, row.status, row.assigneeId])).toEqual([
    ["COMMITTEE_REMOVAL", "OPEN", null],
  ]);

  await page.goto("/admin/personas");
  await expect(page).toHaveURL(/\/app$/);
});

test("Logística ve Personas y Actividades, sin las otras áreas", async ({ page }) => {
  await enterAsDirector(page, "LOGISTICA");
  const nav = page.locator(".admin-sidebar nav");
  await expect(nav.locator("a:not(.admin-pinned a)")).toHaveCount(4);
  const tabs = page.getByRole("navigation", { name: t("T-1502") });
  await expect(tabs.getByRole("link", { name: activities })).toBeVisible();
  await expect(tabs.getByRole("link", { name: people })).toBeVisible();
  for (const name of [communication, allies, finances]) {
    await expect(tabs.getByRole("link", { name })).toHaveCount(0);
  }
  await tabs.getByRole("link", { name: activities }).click();
  await expect(page.getByRole("link", { name: tList("T-652")[1] })).toBeVisible();
  await tabs.getByRole("link", { name: people }).click();
  await expect(page.getByRole("heading", { name: t("T-2145") })).toBeVisible();
  await expectNoViolations(page);
});

test("la codirección del General ve las cinco áreas y no deja un cargo obligatorio vacío", async ({
  page,
}) => {
  await enterAsDirector(page, "GENERAL", true);
  const tabs = page.getByRole("navigation", { name: t("T-1502") });
  for (const name of tList("T-2174")) {
    await expect(tabs.getByRole("link", { name })).toBeVisible();
  }
  const row = page.getByRole("row", { name: /Licencia E2E/ });
  await row.getByRole("link", { name: tList("T-2152")[1] }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel("Financiero", { exact: true }).check();
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(panel.getByRole("alert")).toContainText(tList("T-2281")[2]);
  // La guarda sigue vigente. Para el camino permitido, la misma identidad sintética es veterana.
  const previous = await termByCode(E2E_CALENDAR.previous.code);
  const target = await personByEmail(E2E_LEAVE_EMAIL);
  await getDb()
    .update(membership)
    .set({ firstTermId: previous.id })
    .where(eq(membership.personId, target.id));
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await expect(row).toContainText("Financiero");

  await row.getByRole("link", { name: tList("T-2152")[1] }).click();
  await panel.getByLabel("Financiero", { exact: true }).uncheck();
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(panel.getByRole("alert")).toContainText(t("T-2168", { cargo: "Financiero" }));
  await expectNoViolations(page);
});
