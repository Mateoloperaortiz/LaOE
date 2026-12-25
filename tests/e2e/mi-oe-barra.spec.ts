import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { waitForHydration } from "./hydration";

// La barra de Mi OE (ADR-160): Hoy · Agenda · Asistencia · Juegos · Yo, y una bienvenida en «Hoy» que
// sale una sola vez y no la tapa.

test.use({ storageState: "tests/e2e/.auth/member.json" });

const [today, , attendance, , me] = tList("T-5052");
const [welcomeTitle, , welcomeButton] = tList("T-5058");

test.describe("la primera vez", () => {
  test.use({ newBarWelcomeSeen: false });

  test("la bienvenida dice dónde quedó cada cosa y no vuelve a salir", async ({ page }) => {
    await page.goto("/app");
    const welcome = page.getByRole("region", { name: welcomeTitle, exact: true });
    await expect(welcome).toBeVisible();
    // No es modal: la barra que explica sigue a la mano.
    await expect(
      page
        .getByRole("navigation", { name: t("T-1663"), exact: true })
        .getByRole("link")
        .first(),
    ).toBeVisible();
    await expectNoViolations(page);
    await welcome.getByRole("button", { name: welcomeButton, exact: true }).click();
    await expect(welcome).toBeHidden();
    await page.reload();
    // La muestra un efecto: antes de que corra, tampoco se vería una que sí vuelve a salir.
    await waitForHydration(page, "main h1");
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
    await expect(welcome).toBeHidden();
  });
});

test("Asistencia es el centro de la barra y lleva al carnet, que la deja activa", async ({
  page,
}) => {
  await page.goto("/app");
  const nav = page.getByRole("navigation", { name: t("T-1663"), exact: true });
  await expect(nav.getByRole("link", { name: today, exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const central = nav.getByRole("link", { name: attendance, exact: true });
  await expect(central).toHaveAttribute("data-central", "true");
  await central.click();
  await expect(page).toHaveURL(/\/app\/asistencia$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(attendance);
  await expect(page.getByRole("button", { name: tList("T-5059")[0], exact: true })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole("link", { name: tList("T-5056")[2], exact: true }).click();
  await expect(page).toHaveURL(/\/app\/carnet$/);
  await expect(central).toHaveAttribute("aria-current", "page");
});

test("«Yo» reúne GH Points, la comunidad y la cuenta, y queda activa en sus destinos", async ({
  page,
}) => {
  await page.goto("/app/yo");
  const nav = page.getByRole("navigation", { name: t("T-1663"), exact: true });
  await expect(nav.getByRole("link", { name: me, exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const main = page.getByRole("main");
  for (const name of [t("T-1664"), t("T-1665"), t("T-1666")]) {
    await expect(main.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expectNoViolations(page);
  await main.getByRole("link", { name: new RegExp(`^${t("T-080")}`) }).click();
  await expect(page).toHaveURL(/\/app\/gh-points$/);
  await expect(nav.getByRole("link", { name: me, exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

for (const viewport of [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
  { width: 640, height: 360 },
]) {
  test(`el QR queda completo por encima de la barra en ${viewport.width} × ${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/app/carnet");
    const qr = page.getByRole("img", { name: t("T-400") });
    await expect(qr).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const bottom = await qr.evaluate((node) => node.getBoundingClientRect().bottom);
    const top = await page
      .locator(".member-primary-nav [data-central] .member-tab-icon")
      .evaluate((node) => node.getBoundingClientRect().top);
    expect(bottom).toBeLessThan(top);
  });
}
