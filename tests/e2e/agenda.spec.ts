import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { openActivity } from "./activities";
import { sinViolaciones } from "./axe";
import { withinTermInput } from "./calendar";
import { test } from "./fixtures";
import { openAs } from "./sessions";

// Calendario personal (ADR-038): ADMIN abre una actividad general e2e-; el miembro toma la URL de
// su calendario desde Ajustes, la descarga sin sesión y ve la actividad; regenerar invalida la URL
// anterior.

const TITULO = `e2e-agenda-${Date.now().toString(36)}`;

test("crear actividad y suscribirse, descargar y regenerar el calendario", async ({ browser }) => {
  test.setTimeout(120_000);
  await test.step("queda abierta", async () => {
    const page = await openAs(browser, "admin");

    await openActivity(page, TITULO, withinTermInput());
  });
  await test.step("la URL de Ajustes devuelve un ICS con la actividad y regenerar la invalida", async () => {
    const page = await openAs(browser, "member");

    await page.goto("/app/ajustes#calendario");
    const calendario = page.locator("#calendario");
    await expect(calendario.getByRole("heading", { name: tList("T-133")[2] })).toBeVisible();
    const url = await calendario.getByLabel(t("T-1085")).inputValue();
    expect(url).toMatch(/\/api\/ics\/mi-agenda\.ics\?t=[A-Za-z0-9_-]{24,}$/);
    await expect(calendario.getByRole("link", { name: t("T-1088") })).toHaveAttribute(
      "href",
      /^webcal:\/\//,
    );
    await sinViolaciones(page);

    const ics = await page.request.get(url, { headers: { cookie: "" } });
    expect(ics.status()).toBe(200);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    const cuerpo = await ics.text();
    expect(cuerpo).toContain(`X-WR-CALNAME:${t("T-1085")}`);
    expect(cuerpo).toContain(`SUMMARY:${TITULO}`);
    expect(cuerpo).toContain("UID:ocasion-");

    await calendario.getByRole("button", { name: t("T-1089") }).click();
    await expect(page.getByText(t("T-1090"))).toBeVisible();
    const nueva = await page.locator("#calendario").getByLabel(t("T-1085")).inputValue();
    expect(nueva).not.toBe(url);
    const vieja = await page.request.get(url);
    expect(vieja.status()).toBe(404);
    const vigente = await page.request.get(nueva);
    expect(vigente.status()).toBe(200);
  });
});
