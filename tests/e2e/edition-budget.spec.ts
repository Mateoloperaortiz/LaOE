import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { prepareBoardScenarios } from "../review/board-scenarios";
import { expectNoViolations } from "./axe";
import { signIn } from "./board-sign-in";
import { test } from "./fixtures";

test("Finanzas de INVENTIVA abre su presupuesto con dos autorizaciones y el pago conserva el disponible", async ({
  browser,
}) => {
  test.slow();
  const session = await prepareBoardScenarios();
  const finance = await signIn(browser, session, "macroFinance", "/app/yo");
  await finance.setViewportSize({ width: 375, height: 812 });
  await finance.getByRole("link", { name: t("T-6041"), exact: true }).click();
  await expect(finance.getByRole("link", { name: t("T-5900") })).toHaveCount(0);
  await finance.getByRole("link", { name: tList("T-6043")[0] }).click();
  await finance.locator("[name=name]").fill("Escenario");
  await finance.locator("[name=amount]").fill("100000");
  await finance.getByRole("button", { name: tList("T-6043")[5] }).click();
  await expect(finance.locator("article")).toContainText(tList("T-6047")[3]);
  const other = await signIn(browser, session, "macroMarketing", "/app/macroeventos");
  await expect(other.getByRole("link", { name: t("T-5900") })).toBeVisible();
  await other.goto(finance.url());
  await expect(other.getByText("Escenario")).toHaveCount(0);
  const vp = await signIn(browser, session, "finance", "/admin/mesa");
  await vp
    .getByRole("link")
    .filter({ hasText: tList("T-6043")[0] })
    .click();
  const approve = vp.getByRole("button", { name: tList("T-6048")[0], exact: true });
  await approve.click();
  await expect(approve).toHaveCount(0);
  const support = await signIn(browser, session, "support", "/app/macroeventos");
  const day = await support.locator("input[name=day]").getAttribute("max");
  if (!day) throw new Error("Falta fecha");
  await support.locator("[name=day]").fill(day);
  await support.getByRole("button", { name: tList("T-6047")[2] }).click();
  await expect(support.locator("article")).toContainText(tList("T-6047")[4]);
  await finance.reload();
  await finance
    .locator("summary")
    .filter({ hasText: tList("T-6045")[0] })
    .click();
  await finance.locator("[name=title]").fill("Transporte de equipos");
  await finance.locator("[name=amount]").fill("10000");
  await finance.locator("[name=prerequest]").fill("Solicitud 23");
  await finance.getByRole("button", { name: tList("T-6045")[4] }).click();
  await expect(finance.locator("article")).toContainText("Transporte de equipos");
  await vp.reload();
  await approve.click();
  await expect(approve).toHaveCount(0);
  await finance.reload();
  await finance.locator("[name=day]").fill(day);
  await finance.getByRole("button", { name: tList("T-6046")[1] }).click();
  await expect(finance.locator("article")).toContainText(tList("T-6046")[2]);
  await expect(finance.locator("dl")).toContainText("90.000");
  expect(await finance.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await expectNoViolations(finance);
});
