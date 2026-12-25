import { expect, type Page } from "@playwright/test";
import { verifyCarnet } from "@/modules/identity/domain/carnet-pure";
import { t } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { carnetToken } from "./carnet-token";
import { test } from "./fixtures";
import { exportedOwnData } from "./own-data";
import { openAs } from "./sessions";

// Carnet (ADR-034): el QR lleva un token firmado que `verifyCarnet` acepta.
test.use({ storageState: "tests/e2e/.auth/member.json" });

test("el carnet muestra un QR con un token firmado de 24 horas", async ({ page }) => {
  await page.goto("/app/carnet");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-131"));
  await expect(
    page.getByRole("heading", { level: 2, name: "Miembro E2E", exact: true }),
  ).toHaveText("Miembro E2E");
  const figure = page.locator("figure[data-token]");
  await expect(figure.locator("svg")).toBeVisible();
  await expect(figure.getByText(copyPattern("T-401"))).toBeVisible();
  const token = await carnetToken(page);
  const result = verifyCarnet(token, { secret: process.env.SESSION_SECRET ?? "" });
  expect(result.ok).toBe(true);
  if (result.ok) {
    const remaining = result.expiresAt.getTime() - Date.now();
    expect(remaining).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(remaining).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  }
  await expectNoViolations(page);
});

interface CarnetExport {
  person: { id: string };
  carnet: { revision: number };
  walletPasses: unknown[];
}

const exportCarnet = (page: Page): Promise<CarnetExport> => exportedOwnData(page);

// El servidor de la suite siempre tiene Apple de juguete y Google apagado (ADR-040).
test("ofrece el pase Apple y explica sus datos; Google apagado no se ofrece", async ({ page }) => {
  await page.goto("/app/carnet");
  const apple = page.getByRole("link", { name: t("T-1191"), exact: true });
  await expect(apple).toBeVisible();
  await expect(apple).toHaveAttribute("target", "_blank");
  await expect(page.getByText(copyPattern("T-1215"))).toBeVisible();
  await expect(page.getByRole("link", { name: t("T-1192"), exact: true })).toHaveCount(0);
  const google = await page.request.get("/api/wallet/google");
  expect(google.status()).toBe(404);

  const response = await page.request.get("/api/wallet/apple");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/vnd.apple.pkpass");
  expect(response.headers()["content-disposition"]).toContain("carnet-oe.pkpass");
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect((await response.body()).subarray(0, 4).toString("hex")).toBe("504b0304");
  await expectNoViolations(page);
});

for (const standalone of [false, true]) {
  test(`el click Apple navega ${standalone ? "en la misma ventana de la PWA" : "en otra ventana del navegador"}`, async ({
    page,
    context,
  }) => {
    await page.addInitScript((installed) => {
      Object.defineProperty(navigator, "standalone", { value: installed });
    }, standalone);
    // Respuesta HTML sintética: comprueba navegación, sin emitir un pase ni simular Wallet nativo.
    // La ruta del contexto también intercepta la primera petición de una ventana nueva.
    await context.route("**/api/wallet/apple", (route) =>
      route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: "<h1>Descarga sintética</h1>",
      }),
    );
    await page.goto("/app/carnet");
    const apple = page.getByRole("link", { name: t("T-1191"), exact: true });
    if (standalone) {
      const before = context.pages().length;
      await apple.click();
      await expect(page).toHaveURL(/\/api\/wallet\/apple$/);
      await expect(page.getByRole("heading", { name: "Descarga sintética" })).toBeVisible();
      expect(context.pages()).toHaveLength(before);
    } else {
      const opened = context.waitForEvent("page");
      await apple.click();
      const popup = await opened;
      await expect(popup).toHaveURL(/\/api\/wallet\/apple$/);
      await expect(popup.getByRole("heading", { name: "Descarga sintética" })).toBeVisible();
      await expect(page).toHaveURL(/\/app\/carnet$/);
      await popup.close();
    }
  });
}

test("revoca el QR de billetera y conserva el carnet de Mi OE", async ({ page }) => {
  expect((await page.request.get("/api/wallet/apple")).status()).toBe(200);
  const before = await exportCarnet(page);
  await page.goto("/app/carnet");
  await page
    .locator("summary")
    .filter({ hasText: t("T-1193") })
    .click();
  await expect(page.getByText(copyPattern("T-1194"))).toBeVisible();
  await page.getByRole("button", { name: t("T-1193"), exact: true }).click();
  await expect(page).toHaveURL(/guardado=carnet/);
  await expect(page.getByText(copyPattern("T-1195"))).toBeVisible();
  const token = await carnetToken(page);
  expect(verifyCarnet(token, { secret: process.env.SESSION_SECRET ?? "" }).ok).toBe(true);
  const after = await exportCarnet(page);
  expect(after.carnet.revision).toBe(before.carnet.revision + 1);
  expect(after.carnet).not.toHaveProperty("token");
  expect(JSON.stringify(after.walletPasses)).not.toContain("oe2.");

  await page.goto("/app/carnet");
  await expect(page.getByText(copyPattern("T-1196"))).toBeVisible();
  await expectNoViolations(page);
  expect((await page.request.get("/api/wallet/apple")).status()).toBe(200);
  await page.reload();
  await expect(page.getByText(copyPattern("T-1196"))).toHaveCount(0);
});

test("ADMIN revoca desde Comunicaciones de la 360 y el miembro ve el aviso", async ({
  page,
  browser,
}) => {
  expect((await page.request.get("/api/wallet/apple")).status()).toBe(200);
  const before = await exportCarnet(page);
  const adminPage = await openAs(browser, "admin");
  await adminPage.goto(`/admin/personas/${before.person.id}?pestana=comunicaciones`);
  await expect(adminPage.getByRole("heading", { name: t("T-1209"), exact: true })).toBeVisible();
  await expect(
    adminPage.getByText(copyPattern("T-1210", { plataforma: "Apple Wallet" })),
  ).toBeVisible();
  await adminPage
    .locator("summary")
    .filter({ hasText: t("T-1212") })
    .click();
  await expect(adminPage.getByText(copyPattern("T-1220"))).toBeVisible();
  await adminPage.getByRole("button", { name: t("T-1212"), exact: true }).click();
  await expect(adminPage).toHaveURL(/guardado=carnet/);
  await expect(adminPage.getByText(copyPattern("T-1213"))).toBeVisible();
  await expectNoViolations(adminPage);
  const after = await exportCarnet(page);
  expect(after.carnet.revision).toBe(before.carnet.revision + 1);
  await page.goto("/app/carnet");
  await expect(page.getByText(copyPattern("T-1196"))).toBeVisible();
  await expect(page.locator("figure[data-token]")).toHaveAttribute("data-token", /^oe1\./);
});

test("las rutas Wallet vuelven al carnet tras el ingreso y no guardan respuestas sensibles en caché", async ({
  browser,
}) => {
  const anonymous = await openAs(browser, "visitor");
  const apple = await anonymous.request.get("/api/wallet/apple", { maxRedirects: 0 });
  expect(apple.status()).toBe(302);
  // El ingreso no vuelve a una ruta de API: el pase nombra el carnet (ADR-113).
  const gate = new URL(apple.headers().location ?? "");
  const gatePath = `${gate.pathname}${gate.search}`;
  expect(gatePath).toBe("/ingresar?next=%2Fapp%2Fcarnet%3Fdescarga%3D1");
  expect(apple.headers()["cache-control"]).toContain("no-store");
  expect((await anonymous.request.get(gatePath)).status()).toBe(200);
  const google = await anonymous.request.get("/api/wallet/google", { maxRedirects: 0 });
  expect(google.status()).toBe(404);
  expect(google.headers()["cache-control"]).toContain("no-store");
});
