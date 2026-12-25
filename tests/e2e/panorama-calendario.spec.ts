import { expect } from "@playwright/test";
import { CALENDAR_LAYERS } from "@/app/_lib/calendar-grid";
import { t, tLabels, tList } from "@/shared/copy";
import { APP_TIME_ZONE, atHourIn, dateKeyIn } from "@/shared/lib/dates-pure";
import { seedOccasion } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// El Panorama por rol, el Calendario con sus capas y la ficha de la persona (ADR-169).

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const [boardTitle, ghTitle, , commsTitle] = tList("T-4922");
const [calendarTitle, , monthLabel, , , , , apply] = tList("T-4918");
const layers = tLabels("T-4919", CALENDAR_LAYERS);
const [activityTitle, propertiesTitle, viewLine] = tList("T-4917");

test("el Panorama de ADMIN trae los bloques de junta, gestión humana y comunicaciones", async ({
  page,
}) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-4929"));
  for (const title of [boardTitle, ghTitle, commsTitle]) {
    await expect(page.getByRole("region", { name: title, exact: true })).toBeVisible();
  }
  await expect(
    page.getByRole("region", { name: boardTitle, exact: true }).getByText(tList("T-4923")[0]),
  ).toBeVisible();
  await expectNoViolations(page);
});

test("el Calendario muestra lo de hoy por semana y por mes, y apaga una capa", async ({ page }) => {
  const termRow = await currentTerm();
  // A las 0:00 van primero: la vista por mes solo enseña los primeros del día.
  const startsAt = atHourIn(APP_TIME_ZONE, dateKeyIn(APP_TIME_ZONE, new Date()), 0);
  await seedOccasion(termRow.id, { title: "e2e-Calendario actividad", startsAt });
  await seedOccasion(termRow.id, {
    title: "e2e-Calendario asamblea",
    startsAt,
    kind: "ASSEMBLY",
    assemblyKind: "ORDINARY",
    points: 0,
  });

  await page.goto("/admin/calendario");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(calendarTitle);
  const today = page.locator(".admin-calendar-day[data-hoy='true']");
  await expect(today.getByRole("link", { name: /e2e-Calendario actividad/ })).toBeVisible();
  await expect(today.getByRole("link", { name: /e2e-Calendario asamblea/ })).toBeVisible();
  await expectNoViolations(page);

  await page.getByRole("link", { name: monthLabel, exact: true }).click();
  await expect(page).toHaveURL(/vista=mes/);
  await expect(page.locator(".admin-calendar-day")).toHaveCount(42);
  await expect(today.getByRole("link", { name: /e2e-Calendario actividad/ })).toBeVisible();
  await expect(today.getByRole("link", { name: /e2e-Calendario asamblea/ })).toBeVisible();

  await page.getByRole("checkbox", { name: layers.ACTIVITY, exact: true }).uncheck();
  await page.getByRole("button", { name: apply, exact: true }).click();
  await expect(page).toHaveURL(/capas=/);
  await page.goto(page.url().replace("vista=mes", "vista=semana"));
  await expect(today.getByRole("link", { name: /e2e-Calendario asamblea/ })).toBeVisible();
  await expect(today.getByRole("link", { name: /e2e-Calendario actividad/ })).toHaveCount(0);
});

test("la ficha de la persona abre con su actividad reciente y sus propiedades al lado", async ({
  page,
}) => {
  const member = await memberPerson();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/admin/personas/${member.id}`);
  const activity = page.getByRole("heading", { name: activityTitle, exact: true });
  await expect(activity).toBeVisible();
  const properties = page.getByRole("complementary", { name: propertiesTitle, exact: true });
  await expect(properties).toBeVisible();
  const [center, side] = await Promise.all([activity.boundingBox(), properties.boundingBox()]);
  // Desde 1280 px las propiedades van a la derecha de la actividad.
  expect((side?.x ?? 0) > (center?.x ?? 0)).toBe(true);
  await page.getByRole("link", { name: viewLine, exact: true }).click();
  await expect(page).toHaveURL(/pestana=linea/);
});
