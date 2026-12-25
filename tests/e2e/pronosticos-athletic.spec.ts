import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adjustPointsAs } from "@/modules/participation";
import { workGroup } from "@/modules/permanence/schema";
import { tList } from "@/shared/copy";
import { seedAppointment, seedCheckIn, seedOccasion } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson, workCommitteeId } from "./identities";

// Los pronósticos del Athletic (ADR-197): Gestión Humana fija el tope, quien lidera el Athletic
// crea y abre el pronóstico de un partido, y quien registró su asistencia pronostica desde Mi OE
// con sus GH Points. El miembro de pruebas tiene los tres papeles solo durante la prueba.

const stamp = randomBytes(3).toString("hex");
const matchTitle = `e2e-Partido ${stamp}`;

test.describe("el Athletic, Gestión Humana y quien asiste", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("fijan el tope, abren un pronóstico y pronostican con GH Points", async ({ page }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    await seedAppointment(member.id, current.id, "VP_GH");
    await getDb()
      .update(workGroup)
      .set({ leaderPersonId: member.id })
      .where(eq(workGroup.id, await workCommitteeId("ATHLETIC")));
    const match = await seedOccasion(current.id, {
      title: matchTitle,
      category: "ATHLETIC_MATCH",
      startsAt: new Date(Date.now() + 2 * 3_600_000),
    });
    await seedCheckIn(match.id, member.id, "PENDING");
    await adjustPointsAs(
      { personId: member.id, ip: null },
      { personId: member.id, termId: current.id, points: 5, reason: "e2e-Saldo para pronosticar" },
    );

    const [title, , , capField, saveCap] = tList("T-5146");
    const [, questionField, optionsField, create, open] = tList("T-5147");
    const done = tList("T-4302")[0];

    await page.goto("/admin/pronosticos");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.getByLabel(capField, { exact: true }).fill("20");
    await page.getByRole("button", { name: saveCap, exact: true }).click();
    await expect(page.getByText(done, { exact: true })).toBeVisible();

    const section = page.getByRole("region", { name: matchTitle });
    await section.getByLabel(questionField, { exact: true }).fill("Resultado");
    await section
      .getByLabel(optionsField, { exact: true })
      .fill("Gana la OE\nEmpate\nPierde la OE");
    await section.getByRole("button", { name: create, exact: true }).click();
    const prediction = page
      .getByRole("region", { name: matchTitle })
      .getByRole("article", { name: "Resultado" });
    await prediction.getByRole("button", { name: open, exact: true }).click();
    await expect(
      page.getByRole("region", { name: matchTitle }).getByRole("article", { name: "Resultado" }),
    ).toContainText(tList("T-5148")[1]);
    await expectNoViolations(page);

    const [, , , , simple, , amount, predict, , , , , predicted] = tList("T-5150");
    await page.goto("/app/pronosticos");
    const inMiOe = page.getByRole("region", { name: matchTitle });
    await inMiOe.getByLabel(simple, { exact: true }).selectOption({ label: "Empate" });
    await inMiOe.getByLabel(amount, { exact: true }).first().fill("5");
    await inMiOe.getByRole("button", { name: predict, exact: true }).first().click();
    await expect(page.getByText(predicted, { exact: true })).toBeVisible();
    await expect(page.getByText(`${tList("T-5151")[0]} · 5`)).toBeVisible();
    await expectNoViolations(page);
  });
});
