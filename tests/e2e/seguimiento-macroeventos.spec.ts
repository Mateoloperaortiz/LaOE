import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { tList } from "@/shared/copy";
import { seedAppointment, seedEdition, seedEvent, seedMacroeventDirector } from "../factories";
import { sinViolaciones } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// El seguimiento de los macroeventos (ADR-197): sin el empalme de cada cargo de la mesa, la
// Presidencia no cierra el seguimiento de la edición; la dirección entrega el suyo desde «Tu
// empalme» y entonces sí se cierra. El miembro de pruebas es Presidencia y Dirección General solo
// en la prueba.

const marca = randomBytes(3).toString("hex");

test.describe("la Presidencia y la mesa de un macroevento", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("el seguimiento no se cierra hasta que la dirección entrega su empalme", async ({
    page,
  }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    await seedAppointment(member.id, current.id, "PRESIDENT");
    const eventId = await seedEvent(`e2e-macro-${marca}`, `Macroevento ${marca}`);
    const edicion = await seedEdition(eventId, `e2e-edicion-${marca}`, "Edición de prueba", {
      startsAt: new Date(Date.now() - 20 * 86_400_000),
      endsAt: new Date(Date.now() - 18 * 86_400_000),
    });
    await seedMacroeventDirector(member.id, current.id, edicion, "GENERAL");

    const [titulo] = tList("T-5135");
    const [, , , , , , , , cerrar] = tList("T-5137");
    await page.goto("/admin/cap/ediciones");
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    await page.getByRole("link", { name: `Macroevento ${marca} · Edición de prueba` }).click();
    await page.getByRole("button", { name: cerrar, exact: true }).click();
    const [, , falta] = tList("T-5136");
    await expect(
      page.getByText(falta.replace("{cargos}", "Dirección General"), { exact: true }),
    ).toBeVisible();
    await sinViolaciones(page);

    const [, , , entregar, entregado] = tList("T-5139");
    const [primera] = tList("T-5128");
    await page.goto("/app/yo/empalme");
    await page.getByLabel(primera, { exact: true }).fill("Empezar la convocatoria antes");
    await page.getByRole("button", { name: entregar, exact: true }).click();
    await expect(page.getByText(entregado, { exact: true })).toBeVisible();
    await sinViolaciones(page);

    await page.goto(`/admin/cap/ediciones/${edicion}`);
    await page.getByRole("button", { name: cerrar, exact: true }).click();
    const [, , , , , , , , , cerradoEl] = tList("T-5137");
    await expect(page.getByText(new RegExp(cerradoEl.split("{fecha}")[0] ?? ""))).toBeVisible();
  });
});
