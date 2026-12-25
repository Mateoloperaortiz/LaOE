import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { tList } from "@/shared/copy";
import { seedAppointment, seedEdition, seedEvent, seedMacroeventDirector } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// El seguimiento de los macroeventos (ADR-197): sin el empalme de cada cargo de la mesa, la
// Presidencia no cierra el seguimiento de la edición; la dirección entrega el suyo desde «Tu
// empalme» y entonces sí se cierra. El miembro de pruebas es Presidencia y Dirección General solo
// en la prueba.

const stamp = randomBytes(3).toString("hex");

test.describe("la Presidencia y la mesa de un macroevento", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("el seguimiento no se cierra hasta que la dirección entrega su empalme", async ({
    page,
  }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    await seedAppointment(member.id, current.id, "PRESIDENT");
    const eventId = await seedEvent(`e2e-macro-${stamp}`, `Macroevento ${stamp}`);
    const edition = await seedEdition(eventId, `e2e-edicion-${stamp}`, "Edición de prueba", {
      startsAt: new Date(Date.now() - 20 * 86_400_000),
      endsAt: new Date(Date.now() - 18 * 86_400_000),
    });
    await seedMacroeventDirector(member.id, current.id, edition, "GENERAL");

    const [title] = tList("T-5135");
    const [, , , , , , , , close] = tList("T-5137");
    await page.goto("/admin/cap/ediciones");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.getByRole("link", { name: `Macroevento ${stamp} · Edición de prueba` }).click();
    await page.getByRole("button", { name: close, exact: true }).click();
    const [, , missingOne] = tList("T-5136");
    await expect(
      page.getByText(missingOne.replace("{cargos}", "Dirección General"), { exact: true }),
    ).toBeVisible();
    await expectNoViolations(page);

    const [, , , deliver, delivered] = tList("T-5139");
    const [first] = tList("T-5128");
    await page.goto("/app/yo/empalme");
    await page.getByLabel(first, { exact: true }).fill("Empezar la convocatoria antes");
    await page.getByRole("button", { name: deliver, exact: true }).click();
    await expect(page.getByText(delivered, { exact: true })).toBeVisible();
    await expectNoViolations(page);

    await page.goto(`/admin/cap/ediciones/${edition}`);
    await page.getByRole("button", { name: close, exact: true }).click();
    const [, , , , , , , , , closedOn] = tList("T-5137");
    await expect(page.getByText(new RegExp(closedOn.split("{fecha}")[0] ?? ""))).toBeVisible();
  });
});
