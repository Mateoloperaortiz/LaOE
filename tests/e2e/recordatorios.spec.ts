import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import { term } from "@/modules/terms/schema";
import { tList } from "@/shared/copy";
import { addDays } from "@/shared/lib/dates-pure";
import { copyPattern } from "../helpers/copy";
import { openActivity } from "./activities";
import { E2E_CALENDAR, E2E_TERM, withinTermInput } from "./calendar";
import { test } from "./fixtures";
import { drainEvents } from "./outbox";
import { subscribeDevice } from "./push-device";
import { openAs } from "./sessions";

// Un recordatorio vence cuando su ocasión empieza (ADR-122) y el outbox se drena con la hora real:
// el aviso de una actividad de hoy a las 23:00 se descartaría en una corrida posterior a esa hora.
// Por eso la actividad es de mañana, y `at` fija la hora del tick (07:00 de Bogotá de ese día), no la
// de la entrega. El término se alarga un día para que también el último tenga un mañana.

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-recordatorio";
const LONGER_CALENDAR = {
  ...E2E_CALENDAR,
  current: { ...E2E_TERM, endsOn: addDays(E2E_TERM.endsOn, 1) },
};
const TITLE = `e2e-recordatorio-${Date.now().toString(36)}`;

test("registrar dispositivo y recibir el recordatorio de la actividad", async ({ browser }) => {
  test.setTimeout(120_000);
  await test.step("registra la suscripción ficticia", async () => {
    const page = await openAs(browser, "member");

    await subscribeDevice(page, ENDPOINT);
  });
  await test.step("el tick de las 07:00 deja el recordatorio en el registro de mensajes", async () => {
    const page = await openAs(browser, "admin");

    await getDb()
      .update(term)
      .set({ endsOn: LONGER_CALENDAR.current.endsOn })
      .where(eq(term.code, E2E_TERM.code));
    await openActivity(page, TITLE, withinTermInput(23, LONGER_CALENDAR));

    const at = new Date(`${withinTermInput(7, LONGER_CALENDAR)}:00-05:00`).toISOString();
    await enqueueEvent(getDb(), { type: "participation.reminders", payload: { at } });
    await drainEvents();

    await page.goto("/admin/mensajes?kind=REMINDER");
    const message = page
      .getByRole("row", {
        name: new RegExp(
          `Miembro E2E.*${copyPattern("T-182", { actividad: TITLE }).source.split(" · ")[0]}`,
        ),
      })
      .first();
    await expect(message).toBeVisible();
    await expect(message).toContainText("Miembro E2E");
    await expect(message).toContainText(tList("T-1146")[3]);
    await expect(message).toContainText(tList("T-1147")[0]);
  });
  await test.step("el miembro retira el dispositivo sintético", async () => {
    const page = await openAs(browser, "member");
    const removed = await page.request.delete("/api/push/subscribe", {
      data: { endpoint: ENDPOINT },
    });
    expect(removed.ok()).toBe(true);
  });
});
