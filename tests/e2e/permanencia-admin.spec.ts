import { expect } from "@playwright/test";
import { closeDb } from "@/db/client";
import { t, tList } from "@/shared/copy";
import { seedWorkGroup } from "../factories";
import { copyPattern } from "../helpers/copy";
import { sinViolaciones } from "./axe";
import { E2E_TERM } from "./calendar";
import { test } from "./fixtures";
import { currentTerm, E2E_MEMBER_EMAIL, memberPerson } from "./identities";

// Grupos de trabajo (ADR-036): GH crea un grupo, importa miembros desde un CSV y siembra los
// comités de trabajo; el líder del grupo entra al admin recortado y opera solo el suyo.

test.describe("GH", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("crea un grupo, importa un CSV con el correo del miembro y siembra los comités de trabajo", async ({
    page,
  }) => {
    await page.goto("/admin/permanencia/grupos?nuevo=1");
    const panel = page.getByRole("dialog");
    await panel.getByLabel(tList("T-743")[0]).selectOption({ label: E2E_TERM.code });
    await panel.getByLabel(tList("T-743")[1]).selectOption("GAP");
    await panel.getByLabel(tList("T-743")[2]).fill("e2e-GAP de prueba");
    await panel.getByRole("button", { name: t("T-253") }).click();
    await expect(page.getByText(t("T-259"))).toBeVisible();
    await page.getByRole("link", { name: "e2e-GAP de prueba" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("e2e-GAP de prueba");
    await expect(page.getByText(t("T-759"))).toBeVisible();
    await sinViolaciones(page);

    await page.locator('input[type="file"]').setInputFiles({
      name: "grupo.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`CORREO\n${E2E_MEMBER_EMAIL}\nnadie-e2e@eafit.edu.co\n`),
    });
    await page.getByRole("button", { name: tList("T-748")[3] }).click();
    await expect(page.getByText(copyPattern("T-754", { n: 1, m: 0, k: 0, j: 1 }))).toBeVisible();
    await page.getByRole("button", { name: tList("T-748")[4] }).click();
    await expect(page.getByText(t("T-845", { n: 1 }))).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: new RegExp(`${tList("T-747")[0]} · 1`) }),
    ).toBeVisible();

    await page.goto("/admin/permanencia/grupos");
    await page.getByRole("button", { name: new RegExp(tList("T-746")[1]) }).click();
    await expect(page.getByText(copyPattern("T-756", { término: E2E_TERM.code }))).toBeVisible();
    await sinViolaciones(page);
  });
});

test.describe("líder de grupo", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  let groupId = "";

  test.beforeEach(async () => {
    const member = await memberPerson();
    const current = await currentTerm();
    groupId = await seedWorkGroup(current.id, "e2e-GT que lidero", {
      kind: "GT_MACROEVENT",
      leaderPersonId: member.id,
    });
    await closeDb();
  });

  test("entra derecho a su grupo y no ve el resto del admin", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(new RegExp(`/admin/permanencia/grupos/${groupId}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("e2e-GT que lidero");
    await expect(page.locator("main")).not.toContainText("@eafit.edu.co");
    await expect(page.getByRole("button", { name: tList("T-748")[2] })).toHaveCount(0);
    await sinViolaciones(page);

    await page.goto("/admin/permanencia/grupos");
    await expect(page).toHaveURL(/\/app$/);
  });
});
