import { isNull, sql } from "drizzle-orm";
import type { DomainEvent } from "@/domain-events/define";
import { auditLog, outbox } from "@/modules/system/schema";
import { type Db, getDb } from "./client";

// Un comando es una transacción con la mutación, su auditoría y sus eventos de dominio
// (ADR-012). Si algo falla, no queda nada: ni mutación, ni auditoría, ni evento.

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Base o transacción: lo que reciben los comandos del dominio. */
export type Executor = Db | Tx;

/**
 * Quién ejecuta el comando y desde qué IP. `personId` nulo es el sistema. La IP es obligatoria
 * (ADR-121): quien arma un actor dice de dónde la saca o escribe `null` a propósito.
 */
export interface Actor {
  personId: string | null;
  ip: string | null;
}

/** Un actor que es una persona: el sistema no puede correr ese comando. */
export type PersonActor = Actor & { personId: string };

export const SYSTEM_ACTOR: Actor = { personId: null, ip: null };

/** El id de quien ejecuta un comando que el sistema no puede correr. */
export function requirePersonId(actor: Actor): string {
  if (!actor.personId) {
    throw new Error("Sin persona");
  }
  return actor.personId;
}

interface AuditEntry {
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}

export interface CommandContext {
  tx: Tx;
  actor: Actor;
  audit(entry: AuditEntry): Promise<void>;
  emit(event: DomainEvent): Promise<void>;
}

/** La fila espera su entrega: el predicado de los índices parciales del outbox. */
export const inQueue = [isNull(outbox.processedAt), isNull(outbox.deadLetterAt)];

/**
 * Encola un evento de dominio; con dedupeKey no duplica un pendiente igual. `nextAttemptAt` lleva
 * el reloj de la app, que es el del poller: el de Postgres puede ir adelante y la fila parecería no
 * vencida.
 */
export async function enqueueEvent(
  exec: Executor,
  event: DomainEvent,
  now = new Date(),
): Promise<void> {
  const insert = exec.insert(outbox).values({
    eventType: event.type,
    payload: event.payload,
    dedupeKey: event.dedupeKey ?? null,
    nextAttemptAt: now,
  });
  if (event.dedupeKey === undefined) {
    await insert;
    return;
  }
  await insert.onConflictDoNothing({
    target: outbox.dedupeKey,
    where: sql`${outbox.processedAt} is null and ${outbox.deadLetterAt} is null`,
  });
}

/** Varias lecturas sobre la misma foto de la base, aunque otra conexión escriba en el medio. */
export function readSnapshot<T>(read: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(read, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

export async function runCommand<T>(
  actor: Actor,
  command: (ctx: CommandContext) => Promise<T>,
  options?: Parameters<Db["transaction"]>[1],
): Promise<T> {
  return getDb().transaction(async (tx) => {
    const ctx: CommandContext = {
      tx,
      actor,
      async audit(entry) {
        await tx.insert(auditLog).values({
          actorId: actor.personId,
          ip: actor.ip,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          before: entry.before ?? null,
          after: entry.after ?? null,
        });
      },
      async emit(event) {
        await enqueueEvent(tx, event);
      },
    };
    return command(ctx);
  }, options);
}

/** El comando en su propia transacción, con quién lo ejecuta en vez del contexto. */
export function asCommand<Args extends unknown[], Result>(
  command: (ctx: CommandContext, ...args: Args) => Promise<Result>,
) {
  return (actor: Actor, ...args: Args): Promise<Result> =>
    runCommand(actor, (ctx) => command(ctx, ...args));
}
