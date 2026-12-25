import { expect } from "@playwright/test";
import { getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import { tList } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { openActivity } from "./activities";
import { withinTermInput } from "./calendar";
import { test } from "./fixtures";
import { drenarOutbox } from "./outbox";
import { subscribeDevice } from "./push-device";
import { openAs } from "./sessions";

// Recordatorios (ADR-038): el miembro tiene un dispositivo, ADMIN abre una actividad e2e- de
// mañana, la prueba encola el tick de las 07:00 de Bogotá de ese día y el registro de mensajes
// muestra la fila.
//
// El día es mañana y no hoy porque un recordatorio vence cuando su ocasión empieza (ADR-122) y el
// outbox se drena con la hora real: con una actividad de hoy a las 23:00 el aviso se descartaba, y
// la prueba fallaba, si corría de 23:00 a 23:59 de Bogotá. `at` fija la hora del tick, no la de la
// entrega, así que el de mañana a las 07:00 encola hoy el aviso de «hoy» de esa actividad y le
// quedan más de 23 horas para vencer. Queda una ventana: el último día del término no hay mañana
// dentro de él (`withinTermInput`), el escenario vuelve a ser hoy y esa hora, solo ese día, sigue
// en rojo.

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-recordatorio";
const TITULO = `e2e-recordatorio-${Date.now().toString(36)}`;

test("registrar dispositivo y recibir el recordatorio de la actividad", async ({ browser }) => {
  test.setTimeout(120_000);
  await test.step("registra la suscripción ficticia", async () => {
    const page = await openAs(browser, "member");

    await subscribeDevice(page, ENDPOINT);
  });
  await test.step("el tick de las 07:00 deja el recordatorio en el registro de mensajes", async () => {
    const page = await openAs(browser, "admin");

    await openActivity(page, TITULO, withinTermInput(23));

    const at = new Date(`${withinTermInput(7)}:00-05:00`).toISOString();
    await enqueueEvent(getDb(), { type: "participation.reminders", payload: { at } });
    await drenarOutbox();

    await page.goto("/admin/mensajes?kind=REMINDER");
    const mensaje = page
      .getByRole("row", {
        name: new RegExp(
          `Miembro E2E.*${copyPattern("T-182", { actividad: TITULO }).source.split(" · ")[0]}`,
        ),
      })
      .first();
    await expect(mensaje).toBeVisible();
    await expect(mensaje).toContainText("Miembro E2E");
    await expect(mensaje).toContainText(tList("T-1146")[3]);
    await expect(mensaje).toContainText(tList("T-1147")[0]);
  });
  await test.step("el miembro retira el dispositivo sintético", async () => {
    const page = await openAs(browser, "member");
    const removed = await page.request.delete("/api/push/subscribe", {
      data: { endpoint: ENDPOINT },
    });
    expect(removed.ok()).toBe(true);
  });
});
