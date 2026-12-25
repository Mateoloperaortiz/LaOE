import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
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

/** Cuánto lleva escrito la prueba en la auditoría y en el outbox: lo que no cambia si algo se rechaza. */
export async function writtenRows(): Promise<{ audits: number; events: number }> {
  const [audits] = await getDb().select({ n: count() }).from(auditLog);
  const [events] = await getDb().select({ n: count() }).from(outbox);
  return { audits: audits?.n ?? 0, events: events?.n ?? 0 };
}
