import { expect } from "@playwright/test";
import { runCommand } from "@/db/tx";
import { adjustPointsAs } from "@/modules/participation";
import { closeTermPoints } from "@/modules/terms";
import { t, tList } from "@/shared/copy";
import { seedTerm, seedTermStanding } from "../factories";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { E2E_CALENDAR } from "./calendar";
import { test } from "./fixtures";
import { adminPerson, currentTerm, memberPerson } from "./identities";

// GH Points en Mi OE como miembro (ADR-035): saldo, nivel, movimientos y rankings.
test.use({ storageState: "tests/e2e/.auth/member.json" });

test.beforeEach(async () => {
  const current = await currentTerm();
  const member = await memberPerson();
  const admin = await adminPerson();
  await adjustPointsAs(
    { personId: admin.id, ip: null },
    { personId: member.id, termId: current.id, points: 15, reason: "e2e-Ajuste de prueba" },
  );
});

test("el miembro ve su saldo, su nivel, sus movimientos y los rankings", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByText(copyPattern("T-065"))).toBeVisible();
  await page.getByRole("link", { name: t("T-555") }).click();
  await page.waitForURL(/\/app\/gh-points$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-080"));
  await expect(page.getByRole("heading", { name: copyPattern("T-081") })).toBeVisible();
  await expect(page.getByText(copyPattern("T-535"))).toBeVisible();
  await expect(page.getByText("e2e-Ajuste de prueba")).toBeVisible();
  await expect(page.getByText(t("T-559"))).toBeVisible();
  await expectNoViolations(page);
  const boards = page.getByRole("navigation", { name: t("T-539") });
  await boards.getByRole("link", { name: tList("T-083")[2], exact: true }).click();
  await expect(page).toHaveURL(/tablero=comites/);
  await boards.getByRole("link", { name: tList("T-083")[1], exact: true }).click();
  await expect(page.getByText(copyPattern("T-551"))).toBeVisible();
});

test("el semestre histórico conserva Pilar con 500 GH y distingue un cierre sin foto de constancia", async ({
  page,
}) => {
  const historicalId = await seedTerm(E2E_CALENDAR.previous.code, E2E_CALENDAR.previous);
  const member = await memberPerson();
  const admin = await adminPerson();
  await adjustPointsAs(
    { personId: admin.id, ip: null },
    { personId: member.id, termId: historicalId, points: 500, reason: "Saldo histórico sintético" },
  );
  await page.goto(`/app/gh-points?semestre=${historicalId}`);
  await expect(
    page.getByText(t("T-535", { nivel: tList("T-082")[3] }), { exact: false }),
  ).toBeVisible();
  await page.getByText(t("T-3435"), { exact: true }).click();
  await expect(page.getByText(t("T-3436", { n: 1000 }), { exact: true })).toBeVisible();
  await expect(page.getByText(t("T-3436", { n: 75 }), { exact: true })).toHaveCount(0);

  // Formato de cierre previo a ADR-131: mantiene su saldo y no inventa reconocimiento presencial.
  await runCommand({ personId: admin.id, ip: null }, (ctx) => closeTermPoints(ctx, historicalId));
  await seedTermStanding({
    termId: historicalId,
    topNew: [],
    topVeteran: [],
    topCommittees: [],
    stats: { activeMembers: 1, newMembers: 0, occasions: 0, checkIns: 0, pointsAwarded: 500 },
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: t("T-081", { n: 500 }) })).toBeVisible();
  await expect(page.getByText(t("T-3469"), { exact: true })).toBeVisible();
  await expect(page.getByText(t("T-3462"), { exact: true })).toHaveCount(0);
  await expect(page.getByText(t("T-3447", { n: 0 }), { exact: true })).toHaveCount(0);
  await expectNoViolations(page);
});
