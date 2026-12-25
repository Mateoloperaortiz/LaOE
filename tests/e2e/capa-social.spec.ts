import { expect } from "@playwright/test";
import { runCommand } from "@/db/tx";
import { adjustPointsAs, giveApplauseAs } from "@/modules/participation";
import { createGoal } from "@/modules/participation/domain/goals";
import { createThresholdReward } from "@/modules/participation/domain/threshold-rewards";
import { tList } from "@/shared/copy";
import { seedCommittee, seedCommitteeMembership, seedMember } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { memberIds } from "./identities";

// La capa social (ADR-175, ADR-178) en Mi OE: prender la actividad, aplaudir en el muro del comité,
// ver un aplauso recibido en «Yo», la meta del parche en «Hoy», reclamar una recompensa y la liga.

test.use({ storageState: "tests/e2e/.auth/member.json" });
test.describe.configure({ mode: "serial" });

const [, showActivity, , saveCommunity] = tList("T-4965");
const [applaud, toWhom, message] = tList("T-4972");
const [, claim, claimed] = tList("T-4978");

test("prender la actividad abre la liga, que empieza en Bronce", async ({ page }) => {
  await page.goto("/app/ajustes#notificaciones");
  await page.getByRole("checkbox", { name: showActivity, exact: true }).check();
  await page.getByRole("button", { name: saveCommunity, exact: true }).click();
  await expect(page.getByText(tList("T-4966")[0], { exact: true })).toBeVisible();

  await page.goto("/app/juegos/liga");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(tList("T-4983")[0]);
  await expectNoViolations(page);
});

test("se aplaude en el muro del comité y un aplauso recibido sale en «Yo»", async ({ page }) => {
  const { termId, memberId } = await memberIds();
  const committeeId = await seedCommittee("e2e-social-muro", "Comité Social E2E");
  const mateId = await seedMember("companera.social@eafit.edu.co");
  await seedCommitteeMembership(memberId, committeeId, termId);
  await seedCommitteeMembership(mateId, committeeId, termId);

  await page.goto("/app/comites/e2e-social-muro/muro");
  await page.getByLabel(toWhom, { exact: true }).selectOption({ index: 0 });
  await page.getByLabel(message, { exact: true }).fill("Gracias por la logística de ayer");
  await page.getByRole("button", { name: applaud, exact: true }).click();
  await expect(page).toHaveURL(/aplauso=1/);
  await expectNoViolations(page);

  await giveApplauseAs(
    { personId: mateId, ip: null },
    { toPersonId: memberId, committeeId, message: "Qué berraca la presentación" },
  );
  await page.goto("/app/yo");
  await expect(page.getByText("Qué berraca la presentación")).toBeVisible();
});

test("la meta del parche sale en «Hoy» y una recompensa alcanzada se reclama", async ({ page }) => {
  const { termId, memberId } = await memberIds();
  const actor = { personId: memberId, ip: null };
  await runCommand(actor, (ctx) =>
    createGoal(ctx, {
      title: "e2e-Social cien asistencias",
      metric: "CHECKINS",
      target: 100_000,
      startsOn: "2020-01-01",
      endsOn: "2099-12-31",
    }),
  );
  await runCommand(actor, (ctx) =>
    createThresholdReward(ctx, { termId, points: 1, title: "e2e-Social sticker" }),
  );
  await adjustPointsAs(actor, {
    personId: memberId,
    termId,
    points: 1,
    reason: "E2E capa social",
  });

  await page.goto("/app");
  await expect(page.getByRole("region", { name: tList("T-4975")[0], exact: true })).toContainText(
    "e2e-Social cien asistencias",
  );

  await page.goto("/app/gh-points");
  const reward = page.locator("#recompensas li").filter({ hasText: "e2e-Social sticker" });
  await reward.getByRole("button", { name: claim, exact: true }).click();
  await expect(reward).toContainText(claimed);
});
