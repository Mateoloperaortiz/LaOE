import { expect } from "@playwright/test";
import { getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import { tList } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { openActivity } from "./activities";
import { withinTermInput } from "./calendar";
import { test } from "./fixtures";
import { drainEvents } from "./outbox";
import { subscribeDevice } from "./push-device";
import { openAs } from "./sessions";

// Un recordatorio vence cuando su ocasión empieza (ADR-122) y el outbox se drena con la hora real:
// el aviso de una actividad de hoy a las 23:00 se descartaría en una corrida posterior a esa hora.
// Por eso la actividad es de mañana, y `at` fija la hora del tick (07:00 de Bogotá de ese día), no la
// de la entrega. El último día del término no hay mañana dentro de él (`withinTermInput`): ese día,
// de 23:00 a 23:59, la prueba falla.

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-recordatorio";
const TITLE = `e2e-recordatorio-${Date.now().toString(36)}`;

test("registrar dispositivo y recibir el recordatorio de la actividad", async ({ browser }) => {
  test.setTimeout(120_000);
  await test.step("registra la suscripción ficticia", async () => {
    const page = await openAs(browser, "member");

    await subscribeDevice(page, ENDPOINT);
  });
  await test.step("el tick de las 07:00 deja el recordatorio en el registro de mensajes", async () => {
    const page = await openAs(browser, "admin");

    await openActivity(page, TITLE, withinTermInput(23));

    const at = new Date(`${withinTermInput(7)}:00-05:00`).toISOString();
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
