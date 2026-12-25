import { expect } from "@playwright/test";
import { DESK_SECTIONS } from "@/app/admin/_kit/desk-items";
import { t, tLabels, tList } from "@/shared/copy";
import { seedPerson, seedTask, seedWorkGroup, seedWorkGroupMembership } from "../factories";
import { sinViolaciones } from "./axe";
import { test } from "./fixtures";
import { adminPerson, currentTerm, memberPerson } from "./identities";

// La Mesa (ADR-159): junta lo que le toca a cada actor, lleva cada elemento a su pantalla de origen
// y suma sus pendientes en el contador de la barra superior.

// Por valor y no por posición (ADR-126): la Mesa suma grupos, como «Avales por decidir» (ADR-195).
const secciones = tLabels("T-5046", DESK_SECTIONS);
const [tusTareas, evaluacionesTitulo] = [secciones.tasks, secciones.evaluations];
const [, vencio] = tList("T-5051");
const contador = /^Mesa: \d+ pendientes?$/;

test.describe("ADMIN", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("ve su tarea vencida arriba, con su fecha, y la abre en su pantalla", async ({ page }) => {
    await seedTask("e2e-Mesa: tarea vencida", {
      assigneeId: (await adminPerson()).id,
      dueAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    });
    await page.goto("/admin/mesa");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-5044"));
    await expect(
      page.locator(".admin-sidebar nav").getByRole("link", { name: t("T-5044"), exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".admin-topbar a[href='/admin/mesa']")).toHaveAccessibleName(
      contador,
    );
    const tareas = page.getByRole("region", { name: new RegExp(`^${tusTareas}`) });
    const fila = tareas.getByRole("link", { name: /e2e-Mesa: tarea vencida/ });
    await expect(fila).toContainText(vencio?.split(" {fecha}")[0] ?? "");
    await sinViolaciones(page);
    await fila.click();
    await expect(page).toHaveURL(/\/admin\/tareas$/);
  });
});

test.describe("evaluador de un grupo", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("ve solo sus evaluaciones pendientes, que llevan a su bandeja", async ({ page }) => {
    const current = await currentTerm();
    const evaluado = await seedPerson("e2e-mesa-evaluado@eafit.edu.co");
    const group = await seedWorkGroup(current.id, "e2e-Mesa del evaluador", {
      evaluatorIds: [(await memberPerson()).id],
    });
    await seedWorkGroupMembership(group, evaluado);
    await page.goto("/admin/mesa");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-5044"));
    await expect(page.getByRole("region", { name: new RegExp(`^${tusTareas}`) })).toHaveCount(0);
    const evaluaciones = page.getByRole("region", {
      name: new RegExp(`^${evaluacionesTitulo}`),
    });
    await expect(
      evaluaciones.getByRole("link", { name: tList("T-5050")[0].replace("{n}", "1") }),
    ).toHaveAttribute("href", "/admin/permanencia/evaluaciones");
    await expect(page.locator(".admin-topbar a[href='/admin/mesa']")).toHaveAccessibleName(
      contador,
    );
    await sinViolaciones(page);
  });
});
