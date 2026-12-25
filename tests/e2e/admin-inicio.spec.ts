import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { copyPattern, itemPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";

// Tablero del inicio del admin (ADR-037): las secciones de T-160 enlazan a sus rutas y cada bloque
// del tablero enlaza a su sección. Los datos varían con el resto de la suite, así que se verifica
// la estructura y no las cifras.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("el inicio del admin muestra el tablero con sus bloques y enlaces", async ({ page }) => {
  await page.goto("/admin");
  // El inicio es el Panorama (ADR-169); los bloques de la operación general siguen debajo.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-4929"));

  const navigation = page.locator(".admin-sidebar").getByRole("navigation");
  await expect(navigation.getByRole("link", { name: t("T-4929"), exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await navigation.getByRole("button", { name: tList("T-5040")[2] }).click();
  await expect(
    navigation.getByRole("link", { name: tList("T-908")[2], exact: true }),
  ).toHaveAttribute("href", "/admin/organizaciones");
  const [pending, overdue, requests, responses, pipelines, calls, systemTitle] = tList("T-1033");
  const blocks: Array<[string, string]> = [
    [pending, "/admin/tareas?status=OPEN&assignee=mine"],
    [overdue, "/admin/tareas?status=OPEN"],
    [requests, "/admin/solicitudes"],
    [responses, "/admin/formularios"],
    [pipelines, "/admin/pipelines"],
    [calls, "/admin/convocatorias"],
    [t("T-672"), "/admin/ocasiones?status=OPEN"],
    [systemTitle, "/admin/sistema/jobs"],
  ];
  for (const [title, route] of blocks) {
    const block = page.getByRole("region", { name: title, exact: true });
    await expect(block.getByRole("heading", { level: 2 })).toHaveText(title);
    await expect(block.getByRole("link", { name: t("T-1041") })).toHaveAttribute("href", route);
  }
  await expect(
    page
      .getByRole("region", { name: requests, exact: true })
      .getByText(new RegExp(`^${itemPattern(t("T-1043"), "", "\\d+").source}$`)),
  ).toBeVisible();
  const system = page.getByRole("region", { name: systemTitle, exact: true });
  await expect(
    system.getByText(
      new RegExp(`${copyPattern("T-1039").source}|${copyPattern("T-1045").source}`, "i"),
    ),
  ).toBeVisible();
  await expect(
    system.getByText(new RegExp(copyPattern("T-1040").source.split(" · ").join("|"), "i")),
  ).toBeVisible();
  await expectNoViolations(page);

  // Cada enlace del tablero abre su sección.
  await page
    .getByRole("region", { name: pipelines, exact: true })
    .getByRole("link", { name: t("T-1041") })
    .click();
  await expect(page).toHaveURL(/\/admin\/pipelines$/);
});
