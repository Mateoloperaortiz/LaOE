import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { openActivity } from "./activities";
import { expectNoViolations } from "./axe";
import { withinTermInput } from "./calendar";
import { test } from "./fixtures";
import { openAs } from "./sessions";

// Calendario personal (ADR-038): ADMIN abre una actividad general e2e-; el miembro toma la URL de
// su calendario desde Ajustes, la descarga sin sesión y ve la actividad; regenerar invalida la URL
// anterior.

const TITLE = `e2e-agenda-${Date.now().toString(36)}`;

test("crear actividad y suscribirse, descargar y regenerar el calendario", async ({ browser }) => {
  test.setTimeout(120_000);
  await test.step("queda abierta", async () => {
    const page = await openAs(browser, "admin");

    await openActivity(page, TITLE, withinTermInput());
  });
  await test.step("la URL de Ajustes devuelve un ICS con la actividad y regenerar la invalida", async () => {
    const page = await openAs(browser, "member");

    await page.goto("/app/ajustes#calendario");
    const calendar = page.locator("#calendario");
    await expect(calendar.getByRole("heading", { name: tList("T-133")[2] })).toBeVisible();
    const url = await calendar.getByLabel(t("T-1085")).inputValue();
    expect(url).toMatch(/\/api\/ics\/mi-agenda\.ics\?t=[A-Za-z0-9_-]{24,}$/);
    await expect(calendar.getByRole("link", { name: t("T-1088") })).toHaveAttribute(
      "href",
      /^webcal:\/\//,
    );
    await expectNoViolations(page);

    const ics = await page.request.get(url, { headers: { cookie: "" } });
    expect(ics.status()).toBe(200);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    const body = await ics.text();
    expect(body).toContain(`X-WR-CALNAME:${t("T-1085")}`);
    expect(body).toContain(`SUMMARY:${TITLE}`);
    expect(body).toContain("UID:ocasion-");

    await calendar.getByRole("button", { name: t("T-1089") }).click();
    await expect(page.getByText(t("T-1090"))).toBeVisible();
    const newcomer = await page.locator("#calendario").getByLabel(t("T-1085")).inputValue();
    expect(newcomer).not.toBe(url);
    const old = await page.request.get(url);
    expect(old.status()).toBe(404);
    const current = await page.request.get(newcomer);
    expect(current.status()).toBe(200);
  });
});
