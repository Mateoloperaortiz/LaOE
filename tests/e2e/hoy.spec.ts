import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";

// «Hoy» por urgencia (ADR-160): lo que sigue va primero, después lo que le toca a la persona, y
// cada pendiente lleva a su pantalla de siempre.

test.use({ storageState: "tests/e2e/.auth/member.json" });

test("«Hoy» abre con lo que sigue y lo que te toca, y un pendiente lleva a su pantalla", async ({
  page,
}) => {
  await page.goto("/app");
  const [whatsNext, yourTurn] = tList("T-4890");
  const titles = await page.getByRole("main").getByRole("heading", { level: 2 }).allTextContents();
  expect(titles.indexOf(whatsNext)).toBe(0);
  expect(titles.indexOf(yourTurn)).toBe(1);

  const pending = page.getByRole("region", { name: yourTurn, exact: true });
  const [, availability] = tList("T-4891");
  const availabilityLink = pending.getByRole("link", { name: availability, exact: true });
  await expect(availabilityLink).toBeVisible();
  await expectNoViolations(page);
  await availabilityLink.click();
  await expect(page).toHaveURL(/\/app\/disponibilidad$/);
  expect(t("T-4892", { fecha: "x" })).toContain("x");
});
