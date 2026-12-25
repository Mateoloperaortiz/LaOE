import { expect, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { notificationPreference } from "@/modules/comms/schema";
import { person } from "@/modules/people/schema";
import { t, tList } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { E2E_MEMBER_EMAIL } from "./identities";
import { drainEvents } from "./outbox";
import { openAs } from "./sessions";
import { passStepUpIfNeeded } from "./stepup";

// Campañas (ADR-038-verificacion): plantilla y campaña e2e- a un segmento que solo contiene al
// miembro (por su programa e2e-campana), envío con step-up al mailer de consola, el miembro se da
// de baja por su enlace y una segunda campaña lo omite.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const stamp = Date.now().toString(36);
const TEMPLATE = `e2e-plantilla-${stamp}`;
const SEGMENT = `e2e-segmento-${stamp}`;

async function stepUpIfNeeded(page: Page): Promise<void> {
  await passStepUpIfNeeded(page);
}

async function createCampaign(page: Page, name: string): Promise<void> {
  await page.goto("/admin/campanas");
  await page.getByRole("link", { name: t("T-251") }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel(tList("T-1126")[0], { exact: true }).fill(name);
  await panel.getByLabel(tList("T-1126")[1]).selectOption({ label: TEMPLATE });
  await panel.getByLabel(tList("T-1126")[2]).selectOption({ label: SEGMENT });
  await panel.getByRole("button", { name: t("T-253") }).click();
  await expect(page.getByText(t("T-259"))).toBeVisible();
  await page.getByRole("link", { name: name, exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/campanas\/[a-z0-9]+$/);
}

async function sendNow(page: Page): Promise<void> {
  await page.getByRole("link", { name: t("T-1130") }).click();
  await stepUpIfNeeded(page);
  await expect(page.getByText(copyPattern("T-1131"))).toBeVisible();
  await page.getByRole("button", { name: t("T-1130") }).click();
  await stepUpIfNeeded(page);
  await expect(page.getByText(t("T-1140"))).toBeVisible();
  await drainEvents();
  await page.reload();
}

test("crear campaña, darse de baja y comprobar la exclusión de la siguiente", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await test.step("plantilla, segmento y campaña: el miembro recibe por consola, se da de baja y la siguiente lo omite", async () => {
    const page = await openAs(browser, "admin");

    await page.goto("/admin/plantillas");
    await page.getByRole("link", { name: t("T-251") }).click();
    const panel = page.getByRole("dialog");
    await panel.getByLabel(tList("T-1117")[0]).fill(`e2e-${stamp}`);
    await panel.getByLabel(tList("T-1117")[1], { exact: true }).fill(TEMPLATE);
    await panel.getByLabel(tList("T-1117")[2], { exact: true }).fill("Hola {nombre}");
    await panel
      .getByLabel(tList("T-1117")[3])
      .fill("Sos de **{comités}**.\n\n- Punto uno\n- Punto dos");
    await panel.getByRole("button", { name: t("T-253") }).click();
    await expect(page.getByText(t("T-259"))).toBeVisible();
    await page.getByRole("link", { name: TEMPLATE, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(TEMPLATE);
    await expect(page.getByText("Hola Prueba")).toBeVisible();
    await page.getByRole("button", { name: t("T-1120") }).click();
    await expect(page.getByText(copyPattern("T-1121"))).toBeVisible();
    await expectNoViolations(page);

    await page.goto("/admin/segmentos");
    await page.getByRole("link", { name: t("T-251") }).click();
    const segment = page.getByRole("dialog");
    await segment.getByLabel(tList("T-468")[0], { exact: true }).fill(SEGMENT);
    await segment.getByLabel(tList("T-468")[8]).fill("e2e-campana");
    await segment.getByRole("button", { name: t("T-253") }).click();
    await expect(page.getByText(t("T-259"))).toBeVisible();

    await createCampaign(page, `e2e-campana-${stamp}`);
    await expect(page.getByText(copyPattern("T-1128", { n: 1, m: 1 }))).toBeVisible();
    await expectNoViolations(page);
    await sendNow(page);
    await expect(
      page.getByText(t("T-1133", { enviados: 1, total: 1, fallidos: 0, omitidos: 0 })),
    ).toBeVisible();
    const row = page.getByRole("row", { name: /Miembro E2E/ });
    await expect(row).toContainText(tList("T-1135")[1]);

    await page.goto(`/admin/mensajes?kind=CAMPAIGN`);
    await expect(page.getByRole("row", { name: /Miembro E2E/ }).first()).toContainText(
      "Hola Miembro",
    );

    // La baja: el enlace del pie lleva el token de la persona; se visita sin sesión.
    const [pref] = await getDb()
      .select({ token: notificationPreference.unsubscribeToken })
      .from(notificationPreference)
      .innerJoin(person, eq(person.id, notificationPreference.personId))
      .where(eq(person.email, E2E_MEMBER_EMAIL));
    expect(pref?.token).toBeTruthy();
    await page.context().clearCookies();
    await page.goto(`/baja/${pref?.token}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-1103"));
    await expectNoViolations(page);
    await page.getByRole("button", { name: t("T-1105") }).click();
    await expect(page.getByText(t("T-1106"))).toBeVisible();
    await page.goto("/baja/token-que-no-existe-xxxxx");
    await expect(page.getByText(t("T-1107"))).toBeVisible();
  });
  await test.step("la segunda campaña omite a quien se dio de baja", async () => {
    const page = await openAs(browser, "admin");

    await createCampaign(page, `e2e-segunda-${stamp}`);
    await expect(page.getByText(copyPattern("T-1128", { n: 0, m: 1, a: 0, b: 1 }))).toBeVisible();
    await expect(page.getByText(t("T-1138"))).toBeVisible();
    await page.getByRole("link", { name: t("T-1130") }).click();
    await stepUpIfNeeded(page);
    await expect(page.getByRole("button", { name: t("T-1130") })).toBeDisabled();
    await page.getByRole("button", { name: tList("T-1129")[1] }).click();
    await stepUpIfNeeded(page);
    await expect(page.getByText(copyPattern("T-1139"))).toBeVisible();
    await page.getByRole("button", { name: t("T-1132") }).click();
    await expect(page.getByText(t("T-1141"))).toBeVisible();
  });
});
