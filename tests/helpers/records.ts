import { and, count, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { notificationRequested } from "@/domain-events/comms";
import { message } from "@/modules/comms/schema";
import { auditLog, outbox } from "@/modules/system/schema";

/** Lo que la auditoría guardó de esa acción, si se quiere solo sobre esa entidad. */
export function auditRows(action: string, entityId?: string) {
  const ofAction = eq(auditLog.action, action);
  return getDb()
    .select()
    .from(auditLog)
    .where(entityId === undefined ? ofAction : and(ofAction, eq(auditLog.entityId, entityId)));
}

/** Quién firma cada auditoría de esa acción y desde dónde: el actor del sistema no tiene persona ni IP. */
export function auditActors(
  action: string,
): Promise<{ actorId: string | null; ip: string | null }[]> {
  return getDb()
    .select({ actorId: auditLog.actorId, ip: auditLog.ip })
    .from(auditLog)
    .where(eq(auditLog.action, action));
}

/** Los eventos de ese tipo que quedaron en el outbox, procesados o no. */
export function outboxRows(type: string) {
  return getDb().select().from(outbox).where(eq(outbox.eventType, type));
}

/** Los eventos que el poller todavía no tomó, si se quiere solo los de ese tipo y esa clave. */
export function pendingEvents(type?: string, dedupeKey?: string) {
  return getDb()
    .select({ eventType: outbox.eventType, payload: outbox.payload, dedupeKey: outbox.dedupeKey })
    .from(outbox)
    .where(
      and(
        isNull(outbox.processedAt),
        type === undefined ? undefined : eq(outbox.eventType, type),
        dedupeKey === undefined ? undefined : eq(outbox.dedupeKey, dedupeKey),
      ),
    );
}

/** Los avisos que se pidieron, entregados o no. */
export async function requestedNotices() {
  return (await outboxRows(notificationRequested.type)).map((row) =>
    notificationRequested.schema.parse(row.payload),
  );
}

/** Los mensajes que quedaron registrados para esa persona, por cualquier canal. */
export function messagesOf(personId: string) {
  return getDb().select().from(message).where(eq(message.personId, personId));
}

/** Cuánto lleva escrito la prueba en la auditoría y en el outbox: lo que no cambia si algo se rechaza. */
export async function writtenRows(): Promise<{ audits: number; events: number }> {
  const [audits] = await getDb().select({ n: count() }).from(auditLog);
  const [events] = await getDb().select({ n: count() }).from(outbox);
  return { audits: audits?.n ?? 0, events: events?.n ?? 0 };
}
