import { getDb } from "@/db/client";
import { enqueueEvent } from "@/db/tx";
import {
  NOTIFICATION_MAX_RECIPIENTS,
  type NotificationRequested,
  notificationRequested,
} from "@/domain-events/comms";
import { eventOf } from "@/domain-events/define";

/** Encola un aviso en tandas del tamaño que admite comms; devuelve cuántas. */
export async function enqueueInBatches(
  personIds: string[],
  notification: Omit<NotificationRequested, "recipients">,
  batchKey: string,
): Promise<number> {
  let batches = 0;
  for (let start = 0; start < personIds.length; start += NOTIFICATION_MAX_RECIPIENTS) {
    const recipients = personIds
      .slice(start, start + NOTIFICATION_MAX_RECIPIENTS)
      .map((personId) => ({ personId }));
    await enqueueEvent(
      getDb(),
      eventOf(
        notificationRequested,
        { ...notification, recipients },
        { dedupeKey: `${batchKey}:${batches}` },
      ),
    );
    batches += 1;
  }
  return batches;
}
