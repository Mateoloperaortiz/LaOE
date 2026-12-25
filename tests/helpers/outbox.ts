import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import { drainOutbox } from "@/jobs/testing";
import { outbox } from "@/modules/system/schema";
import { outboxRows } from "./records";

// El drenado de las pruebas vive junto al poller (`src/jobs/testing.ts`); acá queda la puerta por la que
// lo toman integración y E2E.
export { drainOutbox };

/** El instante en que el poller ya reintenta un primer fallo: un minuto después (ADR-012). */
export const afterBackoff = (minutes = 2) => new Date(Date.now() + minutes * 60_000);

/** Encola ese evento y deja que el poller lo entregue. */
export async function deliver(event: Parameters<typeof enqueueEvent>[1]): Promise<void> {
  await enqueueEvent(getDb(), event);
  await drainOutbox();
}

/** El poller entrega otra vez el único evento de ese tipo, como tras una caída a mitad de camino. */
export async function redeliver(type: string): Promise<void> {
  const [event] = await outboxRows(type);
  if (!event) throw new Error(`no hay evento ${type} que reentregar`);
  await getDb()
    .update(outbox)
    .set({ processedAt: null, nextAttemptAt: new Date() })
    .where(eq(outbox.id, event.id));
  await drainOutbox();
}
