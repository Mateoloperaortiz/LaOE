import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { boardCalendarEvent } from "@/modules/people/schema";
import { tList } from "@/shared/copy";
import { seedAppointment } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { currentTerm, memberPerson } from "./identities";

// El calendario de la junta (ADR-197): quien tiene un cargo de la junta agenda por su área o por la
// junta en pleno; las fechas salen en la capa «Junta» del Calendario y lo que cae a la misma hora
// se marca como cruce. Sin Google configurado, la pantalla lo dice y todo queda en la casa. ADMIN
// lo ve sin agendar. El miembro de pruebas es Presidencia solo durante la prueba.

const stamp = randomBytes(3).toString("hex");
// Un día dentro de cinco semanas: la pantalla muestra lo de los próximos meses.
const day = new Date(Date.now() + 35 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const visibleDay = new Intl.DateTimeFormat("es-CO", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
}).format(new Date(`${day}T12:00:00Z`));

test.describe("la Presidencia", () => {
  test.use({ storageState: "tests/e2e/.auth/member.json" });

  test("agenda dos fechas que se cruzan y las ve en la capa «Junta» del Calendario", async ({
    page,
  }) => {
    const current = await currentTerm();
    const member = await memberPerson();
    await seedAppointment(member.id, current.id, "PRESIDENT");

    const [title] = tList("T-5115");
    const [what, area, starts, ends, place] = tList("T-5116");
    const [add, , , , done] = tList("T-5117");
    const [, , off] = tList("T-5119");

    await page.goto("/admin/calendario/junta");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(off)).toBeVisible();
    await expectNoViolations(page);

    const schedule = async (name: string, position: string, from: string, until: string) => {
      await page.getByLabel(what, { exact: true }).fill(name);
      await page.getByLabel(area, { exact: true }).selectOption(position);
      await page.getByLabel(starts, { exact: true }).fill(from);
      await page.getByLabel(ends, { exact: true }).fill(until);
      await page.getByLabel(place, { exact: true }).fill("Bloque 29");
      await page.getByRole("button", { name: add, exact: true }).click();
      // El aviso de la fecha anterior sigue en pantalla: se espera a ver la nueva en la lista.
      await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible();
      await expect(page.getByText(done, { exact: true })).toBeVisible();
    };
    await schedule(`e2e-Reunión de junta ${stamp}`, "BOARD", `${day}T18:00`, `${day}T20:00`);
    await schedule(
      `e2e-Cierre de presupuesto ${stamp}`,
      "PRESIDENT",
      `${day}T19:00`,
      `${day}T21:00`,
    );

    const [saved] = await getDb()
      .select()
      .from(boardCalendarEvent)
      .where(eq(boardCalendarEvent.title, `e2e-Reunión de junta ${stamp}`));
    expect(saved).toMatchObject({
      area: "BOARD",
      origin: "CASA",
      createdById: member.id,
      startsAt: new Date(`${day}T23:00:00Z`),
    });

    await page.goto(`/admin/calendario?vista=semana&fecha=${day}`);
    const region = page.getByRole("region", { name: new RegExp(visibleDay) });
    const [conflictLabel] = tList("T-5122");
    for (const name of [`e2e-Reunión de junta ${stamp}`, `e2e-Cierre de presupuesto ${stamp}`]) {
      const link = region.getByRole("link", { name: new RegExp(name) });
      await expect(link).toBeVisible();
      await expect(link.getByText(conflictLabel, { exact: true })).toBeVisible();
    }
    await expectNoViolations(page);
  });
});

test.describe("ADMIN", () => {
  test.use({ storageState: "tests/e2e/.auth/admin.json" });

  test("ve el calendario de la junta, pero no agenda: agenda quien tiene el cargo", async ({
    page,
  }) => {
    await page.goto("/admin/calendario/junta");
    const [title] = tList("T-5115");
    const [add] = tList("T-5117");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("button", { name: add, exact: true })).toHaveCount(0);
  });
});
