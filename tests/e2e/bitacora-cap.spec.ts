import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { capCompanion, followUpEntry } from "@/modules/permanence/schema";
import { tList } from "@/shared/copy";
import { seedAppointment, seedCommittee, seedWorkGroupMembership } from "../factories";
import { sinViolaciones } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson, workCommitteeId } from "./identities";

// La bitácora del CAP (ADR-197): la Presidencia asigna el acompañante de un comité, escribe el plan
// del mes y cambia las preguntas de la nota de reunión. El miembro de pruebas es Presidencia y está
// en el CAP solo durante la prueba.

const marca = randomBytes(3).toString("hex");

test.describe("la Presidencia", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("asigna el acompañante, escribe el plan del mes y cambia las preguntas de la reunión", async ({
    page,
  }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    await seedAppointment(member.id, current.id, "PRESIDENT");
    await seedWorkGroupMembership(await workCommitteeId("CAP"), member.id);
    const nombre = `Comité Bitácora ${marca}`;
    const comite = await seedCommittee(`e2e-bitacora-${marca}`, nombre);

    const [titulo, , , asignar, plantillas, , volver] = tList("T-5130");
    const [, acompanante] = tList("T-5131");
    await page.goto("/admin/cap");
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    await page.getByLabel(`${acompanante}: ${nombre}`, { exact: true }).selectOption(member.id);
    await page
      .getByRole("row", { name: new RegExp(nombre) })
      .getByRole("button", { name: asignar, exact: true })
      .click();
    await expect(page.getByText(tList("T-4302")[0], { exact: true })).toBeVisible();
    await sinViolaciones(page);

    await page.getByRole("link", { name: nombre, exact: true }).click();
    const [primera] = tList("T-5124");
    const [, guardarPlan] = tList("T-5132");
    await page.getByLabel(primera, { exact: true }).fill("Cerrar la convocatoria del semestre");
    await page.getByRole("button", { name: guardarPlan, exact: true }).click();
    await expect(page.getByText("Cerrar la convocatoria del semestre").last()).toBeVisible();
    await sinViolaciones(page);
    const [plan] = await getDb()
      .select()
      .from(followUpEntry)
      .where(eq(followUpEntry.committeeId, comite));
    const [asignado] = await getDb()
      .select()
      .from(capCompanion)
      .where(eq(capCompanion.committeeId, comite));
    expect(plan).toMatchObject({ kind: "CAP_PLAN", authorId: member.id });
    expect(asignado?.personId).toBe(member.id);

    await page.getByRole("link", { name: volver, exact: true }).click();
    await page.getByRole("link", { name: plantillas, exact: true }).click();
    const formatos = tList("T-5123");
    const [, , unaPorLinea, guardarPreguntas] = tList("T-5134");
    await page
      .getByLabel(`${formatos[1]}: ${unaPorLinea}`, { exact: true })
      .fill("¿Qué avanzó la mesa?\n¿Qué hay que reconocer?");
    await page.getByRole("button", { name: guardarPreguntas, exact: true }).nth(1).click();
    await expect(page.getByText(tList("T-4302")[0], { exact: true })).toBeVisible();
    await sinViolaciones(page);

    await page.goto(`/admin/cap/e2e-bitacora-${marca}`);
    await expect(page.getByLabel("¿Qué avanzó la mesa?", { exact: true })).toBeVisible();
  });
});
