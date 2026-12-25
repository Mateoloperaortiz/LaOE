import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { request } from "@/modules/crm/schema";
import { checkIn } from "@/modules/participation/schema";
import { t, tList } from "@/shared/copy";
import { seedCheckIn, seedOccasion, seedRequest } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { memberIds } from "./identities";

// El modo de campo (ADR-168) en el ancho de un celular: la ocasión de hoy con lo registrado y lo
// pendiente, el camino al modo anfitrión y sus pendientes, y la excusa que se aprueba con un toque.

test.use({ storageState: "tests/e2e/.auth/admin.json", viewport: { width: 390, height: 844 } });

const [fieldModeTitle] = tList("T-4909");
const [, scan] = tList("T-4910");
const [excusesTitle, approveExcuse] = tList("T-4912");
const [approve] = tList("T-592");

test("la ocasión de hoy lleva al modo anfitrión, donde se aprueba lo pendiente", async ({
  page,
}) => {
  const { termId, memberId } = await memberIds();
  const seeded = await seedOccasion(termId, {
    title: "e2e-Campo ocasión de hoy",
    approval: "MANUAL",
  });
  await seedCheckIn(seeded.id, memberId, "PENDING");

  await page.goto("/admin/campo");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fieldModeTitle);
  const card = page.locator(".admin-campo-tarjeta").filter({ hasText: "e2e-Campo ocasión de hoy" });
  await expect(card).toContainText(t("T-4911", { n: 0, p: 1 }));
  await expectNoViolations(page);
  await card.getByRole("link", { name: scan, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/ocasiones/${seeded.id}/anfitrion`));

  const pending = page.getByRole("region", { name: new RegExp(`^${t("T-591")}`) });
  await expect(pending).toBeVisible();
  await pending.getByRole("button", { name: approve, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/ocasiones/${seeded.id}/anfitrion`));
  await expect(pending).toBeHidden();
  const [row] = await getDb()
    .select({ status: checkIn.status })
    .from(checkIn)
    .where(eq(checkIn.occasionId, seeded.id));
  expect(row?.status).toBe("APPROVED");
});

test("una excusa a tiempo se aprueba con un toque y vuelve al campo", async ({ page }) => {
  const { termId, memberId } = await memberIds();
  const seeded = await seedOccasion(termId, {
    title: "e2e-Campo asamblea con excusa",
    kind: "ASSEMBLY",
    assemblyKind: "ORDINARY",
    points: 0,
    status: "CLOSED",
  });
  const requestId = await seedRequest(memberId, termId, "EXCUSE", {
    occasionId: seeded.id,
    payload: { occasionId: seeded.id, cause: "ACADEMIC", reason: "Parcial a la misma hora" },
  });

  await page.goto("/admin/campo");
  const excuses = page.getByRole("region", { name: excusesTitle, exact: true });
  const card = excuses
    .locator(".admin-campo-tarjeta")
    .filter({ hasText: "e2e-Campo asamblea con excusa" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: approveExcuse, exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/campo\?.*decidida=APPROVED/);
  await expect
    .poll(async () => {
      const [row] = await getDb()
        .select({ status: request.status })
        .from(request)
        .where(eq(request.id, requestId));
      return row?.status;
    })
    .toBe("APPROVED");
});

test("la Mesa ofrece el modo de campo en el celular y el menú lo lleva", async ({ page }) => {
  await page.goto("/admin/mesa");
  await expect(page.getByRole("link", { name: t("T-4916"), exact: true })).toBeVisible();
  await page.getByRole("button", { name: t("T-1402") }).click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: fieldModeTitle, exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("link", { name: t("T-4916"), exact: true })).toBeHidden();
});
