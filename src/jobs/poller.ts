import { and, asc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import type { Tx } from "@/db/tx";
import { OUTBOX_PENDING_KEY_INDEX, outbox } from "@/modules/system/schema";
import { withoutQueryValues } from "@/shared/lib/error-sanitizer";
import { withTimeout } from "@/shared/lib/timeout";
import { logger } from "@/shared/log";
import { backoffFor, isDeadAfter } from "./backoff";
import { getHandlers } from "./registry";

// Poller del outbox (ADR-012, ADR-021, ADR-118). Cada evento se entrega en dos transacciones:
// 1. La toma (`take`) cuenta el intento, corre `nextAttemptAt`, guarda la clave en `takenDedupeKey`
// y confirma: si el proceso muere después, el intento ya está contado. Sin la clave, un emit que
// llegue mientras corre entra como evento nuevo.
// 2. La entrega (`processOne`) vuelve a bloquear la fila y la sostiene mientras corren los
// handlers, que trabajan con sus propias conexiones.
// El reloj entra como función: cada instante se lee cuando pasa, no al arrancar el lote.

type Clock = () => Date;

const systemClock: Clock = () => new Date();

type ProcessOutcome = "idle" | "processed" | "failed";

type OutboxRow = typeof outbox.$inferSelect;
type Failure = Pick<OutboxRow, "lastError" | "nextAttemptAt"> & { deadLetterAt?: Date };

const inQueue = [isNull(outbox.processedAt), isNull(outbox.deadLetterAt)];

/**
 * Los intentos pueden no ser suyos: un pendiente hereda los de la fila de su clave que murió tomada
 * (`supersede`) y puede ir a dead letter sin haber corrido.
 */
const UNFINISHED =
  "Gastó sus intentos, propios o heredados de otro evento de su clave, sin terminar el último: el proceso se detuvo con ese intento en curso";

/** Cuántas veces vuelve a intentar un arranque con una clave cuyo ocupante cambia en ese instante. */
const RESTORE_ROUNDS = 3;

interface Taken {
  row: OutboxRow;
  /** La clave de deduplicación de la fila: la que traía o la que quedó guardada de una toma anterior. */
  key: string | null;
  attempt: number;
  /** Ya había gastado sus intentos: la toma la dejó en dead letter y sus handlers no corren. */
  exhausted: boolean;
}

/**
 * Toma la fila vencida más vieja y confirma. La que llega con todos sus intentos gastados no
 * terminó el último, porque un fallo anotado la habría dejado en dead letter: va allá sin volver a
 * correr.
 */
async function take(dueBy: Date, clock: Clock): Promise<Taken | null> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(outbox)
      .where(and(...inQueue, lte(outbox.nextAttemptAt, dueBy)))
      .orderBy(asc(outbox.nextAttemptAt), asc(outbox.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!row) {
      return null;
    }
    const takenAt = clock();
    // Si un intento anterior no alcanzó a devolverla, la clave es la que quedó guardada.
    const key = row.dedupeKey ?? row.takenDedupeKey;
    if (isDeadAfter(row.attempts)) {
      const lastError = row.lastError
        ? `${UNFINISHED}. Último error: ${row.lastError}`
        : UNFINISHED;
      await tx
        .update(outbox)
        .set({
          deadLetterAt: takenAt,
          lastError: lastError.slice(0, 2_000),
          // En dead letter no choca con ningún pendiente, y es lo que mira quien la reintenta.
          dedupeKey: key,
          takenDedupeKey: null,
        })
        .where(eq(outbox.id, row.id));
      return { row, key, attempt: row.attempts, exhausted: true };
    }
    const attempt = row.attempts + 1;
    await tx
      .update(outbox)
      .set({
        attempts: attempt,
        nextAttemptAt: new Date(takenAt.getTime() + backoffFor(attempt)),
        // La clave deduplica lo que está en cola y esta fila ya no lo está: el handler puede haber
        // leído antes del cambio que trae el emit siguiente.
        dedupeKey: null,
        takenDedupeKey: key,
      })
      .where(eq(outbox.id, row.id));
    return { row, key, attempt, exhausted: false };
  });
}

/**
 * `handlerTimeoutMs` cubre todos los handlers del evento (ADR-079): pasado ese tiempo el intento
 * queda fallido y la cola sigue. `dueBy` es hasta qué instante una fila cuenta como vencida: un
 * lote pasa el de su arranque, para que lo que encolen sus handlers espere al lote siguiente.
 */
export async function processOne(
  clock: Clock = systemClock,
  handlerTimeoutMs = 0,
  dueBy: Date = clock(),
): Promise<ProcessOutcome> {
  const taken = await take(dueBy, clock);
  if (!taken) {
    return "idle";
  }
  const { row, key, attempt } = taken;
  const log = logger.child({ job: row.eventType, outboxId: row.id, attempt });
  if (taken.exhausted) {
    log.warn({ deadLetter: true }, "gastó sus intentos sin terminar: no corre más");
    return "failed";
  }
  return getDb().transaction(async (tx) => {
    // Con la fila bloqueada, otro poller la salta aunque su espera venza mientras corre.
    const [held] = await tx
      .select({ id: outbox.id })
      .from(outbox)
      .where(
        and(
          eq(outbox.id, row.id),
          eq(outbox.attempts, attempt),
          ...inQueue,
          // Tomada va sin clave. Si la tiene, un proceso que arrancaba se la devolvió en este instante.
          isNull(outbox.dedupeKey),
        ),
      )
      .for("update");
    if (!held) {
      // Cambió entre la toma y el bloqueo: este intento ya no es de nadie y la fila espera su
      // reintento.
      log.warn("la fila tomada cambió antes de correr: se deja");
      return "idle";
    }
    try {
      await runHandlers(taken, log, clock, handlerTimeoutMs);
      await tx
        .update(outbox)
        .set({ processedAt: clock(), lastError: null, dedupeKey: key, takenDedupeKey: null })
        .where(eq(outbox.id, row.id));
      log.debug("procesado");
      return "processed";
    } catch (error) {
      // Sin los valores de la consulta que falló: quedarían a la vista en /admin/sistema/jobs
      // (ADR-119).
      const message =
        error instanceof Error ? withoutQueryValues(error, error.message) : String(error);
      const dead = isDeadAfter(attempt);
      // El handler pudo tardar hasta su límite: la espera corre desde ahora, no desde la toma.
      const failedAt = clock();
      const keyBack = await recordFailure(tx, row.id, key, {
        lastError: message.slice(0, 2_000),
        nextAttemptAt: new Date(failedAt.getTime() + backoffFor(attempt)),
        ...(dead ? { deadLetterAt: failedAt } : {}),
      });
      log.warn({ err: error, deadLetter: dead, keyBack }, "falló");
      return "failed";
    }
  });
}

async function runHandlers(
  { row, attempt }: Taken,
  log: typeof logger,
  clock: Clock,
  timeoutMs: number,
): Promise<void> {
  const handlers = getHandlers(row.eventType);
  if (handlers.length === 0) {
    // Un evento de dominio sin suscriptores (ADR-034) se da por procesado: no es un error.
    log.warn("sin handler: evento descartado");
  }
  let abandoned = false;
  const chain = async () => {
    for (const handler of handlers) {
      if (abandoned) {
        return;
      }
      await handler(row.payload, { id: row.id, attempt, log, now: clock() });
    }
  };
  try {
    await withTimeout(chain(), timeoutMs, `El evento ${row.eventType}`);
  } catch (error) {
    // Tras un límite vencido, la cadena sigue sola: que no arranque los handlers que le faltaban.
    abandoned = true;
    throw error;
  }
}

/**
 * Anota el fallo y le devuelve a la fila su clave, para que siga siendo el único pendiente de ella.
 * Si otro ya la ocupa, reintenta sin clave; devuelve si la recuperó.
 */
async function recordFailure(
  tx: Tx,
  id: string,
  key: string | null,
  failure: Failure,
): Promise<boolean> {
  if (await setWithKey(tx, id, key, failure)) {
    return true;
  }
  // La clave sigue guardada en `takenDedupeKey`: la recupera en otro intento o en un arranque.
  await tx.update(outbox).set(failure).where(eq(outbox.id, id));
  return false;
}

/**
 * Escribe en la fila junto con su clave, o responde `false` si otro pendiente ya la ocupa. Lo decide
 * el índice único y no una lectura previa, porque el emit puede estar confirmándose en este
 * instante; va en un savepoint para que su rechazo no aborte la transacción.
 */
async function setWithKey(
  tx: Tx,
  id: string,
  key: string | null,
  failure?: Failure,
): Promise<boolean> {
  try {
    await tx.transaction((savepoint) =>
      savepoint
        .update(outbox)
        .set({ ...failure, dedupeKey: key, takenDedupeKey: null })
        .where(eq(outbox.id, id)),
    );
    return true;
  } catch (error) {
    if (!isUniqueViolation(error, OUTBOX_PENDING_KEY_INDEX)) {
      throw error;
    }
    return false;
  }
}

const orphaned = and(isNotNull(outbox.takenDedupeKey), isNull(outbox.dedupeKey), ...inQueue);

/** Le devuelve su clave a una fila sin dueño o la da por atendida; `null` si no quedó resuelta. */
async function restoreTakenKey(id: string, clock: Clock) {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(outbox)
      .where(and(eq(outbox.id, id), orphaned))
      .for("update", { skipLocked: true });
    const key = row?.takenDedupeKey;
    if (!row || !key) {
      return null;
    }
    // El ocupante puede cambiar entre el rechazo del índice y su bloqueo: si otro poller lo tomó,
    // la clave quedó libre y se vuelve a intentar. Lo que no se resuelva espera al arranque
    // siguiente.
    for (let round = 0; round < RESTORE_ROUNDS; round += 1) {
      if (await setWithKey(tx, id, key)) {
        return { restored: true as const };
      }
      const heirId = await supersede(tx, row, key, clock());
      if (heirId) {
        return { restored: false as const, heirId, job: row.eventType, attempts: row.attempts };
      }
    }
    return null;
  });
}

/**
 * Al arrancar, atiende las filas que quedaron tomadas porque el proceso murió o porque fallaron con
 * su clave ocupada: recuperan la clave o, si otro pendiente la tiene, ese hereda sus intentos y su
 * espera (`supersede`). Sin esto, el emit siguiente entraría con cinco intentos nuevos y un evento
 * que tumba el proceso lo volvería a tumbar siempre.
 * Van de la más vieja a la más nueva: de dos con la misma clave, la más vieja la recupera.
 */
export async function restoreTakenKeys(
  clock: Clock = systemClock,
): Promise<{ restored: number; superseded: number }> {
  const candidates = await getDb()
    .select({ id: outbox.id })
    .from(outbox)
    .where(orphaned)
    .orderBy(asc(outbox.createdAt), asc(outbox.id));
  const result = { restored: 0, superseded: 0 };
  for (const { id } of candidates) {
    const outcome = await restoreTakenKey(id, clock);
    if (outcome?.restored) {
      result.restored += 1;
    } else if (outcome) {
      result.superseded += 1;
      // Con los dos ids alcanza para seguirle el rastro en /admin/sistema/jobs; nada del payload.
      logger.warn(
        {
          job: outcome.job,
          outboxId: id,
          supersededBy: outcome.heirId,
          attempts: outcome.attempts,
        },
        "evento tomado sin dueño dado por atendido: el pendiente de su clave hereda sus intentos y su espera",
      );
    }
  }
  return result;
}

/**
 * Otro pendiente ya tiene la clave de la fila sin dueño y hace también su trabajo: hereda el mayor
 * de los dos intentos y la espera más tardía, y la fila se da por atendida (ADR-113 regla 8).
 * Bloquea al pendiente antes de escribirle y devuelve su id, o `null` si ya no está en cola o es de
 * otro tipo de evento.
 */
async function supersede(
  tx: Tx,
  orphan: OutboxRow,
  key: string,
  now: Date,
): Promise<string | null> {
  const [heir] = await tx
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(
        eq(outbox.dedupeKey, key),
        // Solo vale por la fila un evento de su mismo tipo: los handlers de otro no hacen su trabajo.
        eq(outbox.eventType, orphan.eventType),
        ...inQueue,
      ),
    )
    .for("update");
  if (!heir) {
    return null;
  }
  await tx
    .update(outbox)
    .set({
      attempts: sql`greatest(${outbox.attempts}, ${orphan.attempts})`,
      nextAttemptAt: sql`greatest(${outbox.nextAttemptAt}, ${orphan.nextAttemptAt.toISOString()}::timestamptz)`,
    })
    .where(eq(outbox.id, heir.id));
  // Sale de la cola sin correr: conserva sus intentos y, como todo lo procesado, queda sin error.
  await tx
    .update(outbox)
    .set({ processedAt: now, lastError: null, dedupeKey: key, takenDedupeKey: null })
    .where(eq(outbox.id, orphan.id));
  return heir.id;
}

export interface DrainResult {
  processed: number;
  failed: number;
}

/** Procesa hasta `batchSize` filas que ya estaban vencidas cuando arrancó el lote. */
export async function drain(
  batchSize: number,
  clock: Clock = systemClock,
  handlerTimeoutMs = 0,
): Promise<DrainResult> {
  const result: DrainResult = { processed: 0, failed: 0 };
  const dueBy = clock();
  for (let i = 0; i < batchSize; i += 1) {
    const outcome = await processOne(clock, handlerTimeoutMs, dueBy);
    if (outcome === "idle") {
      break;
    }
    result[outcome]++;
  }
  return result;
}

interface PollerOptions {
  intervalMs: number;
  batchSize: number;
  handlerTimeoutMs: number;
}

export interface Poller {
  stop(): Promise<void>;
}

export function startPoller(options: PollerOptions): Poller {
  let stopped = false;
  let running: Promise<void> = Promise.resolve();
  let timer: NodeJS.Timeout | undefined;

  const tick = async () => {
    if (stopped) {
      return;
    }
    try {
      const result = await drain(options.batchSize, systemClock, options.handlerTimeoutMs);
      if (result.processed + result.failed > 0) {
        logger.info(result, "outbox drenado");
      }
    } catch (error) {
      logger.error({ err: error }, "el poller falló");
    } finally {
      if (!stopped) {
        timer = setTimeout(() => {
          running = tick();
        }, options.intervalMs);
      }
    }
  };

  const start = async () => {
    try {
      const { restored, superseded } = await restoreTakenKeys();
      if (restored + superseded > 0) {
        logger.warn(
          { restored, superseded },
          "eventos que quedaron tomados: claves devueltas o trabajo heredado por otro pendiente",
        );
      }
    } catch (error) {
      logger.error({ err: error }, "no se pudieron atender los eventos que quedaron tomados");
    }
    await tick();
  };

  running = start();
  logger.info(
    { intervalMs: options.intervalMs, batchSize: options.batchSize },
    "poller del outbox arrancado",
  );

  return {
    async stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
      }
      await running;
    },
  };
}
