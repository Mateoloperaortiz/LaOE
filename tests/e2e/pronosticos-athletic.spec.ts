import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adjustPointsAs } from "@/modules/participation";
import { workGroup } from "@/modules/permanence/schema";
import { tList } from "@/shared/copy";
import { seedAppointment, seedCheckIn, seedOccasion } from "../factories";
import { sinViolaciones } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson, workCommitteeId } from "./identities";

// Los pronósticos del Athletic (ADR-197): Gestión Humana fija el tope, quien lidera el Athletic
// crea y abre el pronóstico de un partido, y quien registró su asistencia pronostica desde Mi OE
// con sus GH Points. El miembro de pruebas tiene los tres papeles solo durante la prueba.

const marca = randomBytes(3).toString("hex");
const partido = `e2e-Partido ${marca}`;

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
      title: partido,
      category: "ATHLETIC_MATCH",
      startsAt: new Date(Date.now() + 2 * 3_600_000),
    });
    await seedCheckIn(match.id, member.id, "PENDING");
    await adjustPointsAs(
      { personId: member.id, ip: null },
      { personId: member.id, termId: current.id, points: 5, reason: "e2e-Saldo para pronosticar" },
    );

    const [titulo, , , topeCampo, guardarTope] = tList("T-5146");
    const [, queCampo, opcionesCampo, crear, abrir] = tList("T-5147");
    const listo = tList("T-4302")[0];

    await page.goto("/admin/pronosticos");
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    await page.getByLabel(topeCampo, { exact: true }).fill("20");
    await page.getByRole("button", { name: guardarTope, exact: true }).click();
    await expect(page.getByText(listo, { exact: true })).toBeVisible();

    const seccion = page.getByRole("region", { name: partido });
    await seccion.getByLabel(queCampo, { exact: true }).fill("Resultado");
    await seccion
      .getByLabel(opcionesCampo, { exact: true })
      .fill("Gana la OE\nEmpate\nPierde la OE");
    await seccion.getByRole("button", { name: crear, exact: true }).click();
    const pronostico = page
      .getByRole("region", { name: partido })
      .getByRole("article", { name: "Resultado" });
    await pronostico.getByRole("button", { name: abrir, exact: true }).click();
    await expect(
      page.getByRole("region", { name: partido }).getByRole("article", { name: "Resultado" }),
    ).toContainText(tList("T-5148")[1]);
    await sinViolaciones(page);

    const [, , , , sencillo, , cuanto, pronosticar, , , , , hecho] = tList("T-5150");
    await page.goto("/app/pronosticos");
    const enMiOe = page.getByRole("region", { name: partido });
    await enMiOe.getByLabel(sencillo, { exact: true }).selectOption({ label: "Empate" });
    await enMiOe.getByLabel(cuanto, { exact: true }).first().fill("5");
    await enMiOe.getByRole("button", { name: pronosticar, exact: true }).first().click();
    await expect(page.getByText(hecho, { exact: true })).toBeVisible();
    await expect(page.getByText(`${tList("T-5151")[0]} · 5`)).toBeVisible();
    await sinViolaciones(page);
  });
});
