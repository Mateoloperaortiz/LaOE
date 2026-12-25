import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { E2E_TERM } from "./calendar";
import { test } from "./fixtures";
import { E2E_CLOSING_TERM, termByCode } from "./identities";

// Cierre de puntos como ADMIN (ADR-035) sobre el término de pruebas que siembra el global-setup;
// nunca sobre el término actual.
test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("GH ve las asambleas del término y cierra los puntos con el standing congelado", async ({
  page,
}) => {
  const { id: termId } = await termByCode(E2E_CLOSING_TERM);
  await page.goto("/admin/asambleas");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    t("T-637", { término: E2E_TERM.code }),
  );
  await expect(page.getByRole("link", { name: tList("T-639")[1], exact: true })).toBeVisible();
  await expectNoViolations(page);

  await page.goto(`/admin/cierre?termId=${termId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    t("T-644", { término: E2E_CLOSING_TERM }),
  );
  await page.getByRole("link", { name: t("T-647") }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText(copyPattern("T-163", { término: "2019-2" }))).toBeVisible();
  await panel.getByRole("button", { name: t("T-647") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await expect(page.getByText(copyPattern("T-648"))).toBeVisible();
  await expect(page.getByRole("heading", { name: tList("T-649")[0] })).toBeVisible();
  await expectNoViolations(page);

  // Los exportes de participación salen en CSV; los personales quedan auditados con el step-up del ingreso.
  const occasions = await page.request.get("/api/export/ocasiones");
  expect(occasions.status()).toBe(200);
  expect(occasions.headers()["content-type"]).toContain("text/csv");
  expect(await occasions.text()).toContain("titulo");
  for (const kind of ["check-ins", "ledger", "rankings", "asambleas"]) {
    const response = await page.request.get(`/api/export/${kind}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain(`${kind}-`);
  }
  await page.goto("/admin/sistema/alias");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(tList("T-658")[0]);
});
