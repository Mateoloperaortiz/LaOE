import { eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { type Actor, type CommandContext, runCommand, type Tx } from "@/db/tx";
import { person } from "@/modules/people/schema";
import { term } from "@/modules/terms/schema";

// Candados retenidos a propósito. Lanzar dos solicitudes a la vez no fija cuál entra primero: la prueba
// deja una transacción escrita y sin confirmar, le pregunta a PostgreSQL si la otra ya hace cola y
// recién entonces la suelta.

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

export interface Held {
  /** La conexión que retiene: `waitingOn(pid)` dice cuántas la esperan. */
  pid: number;
  release: () => void;
  done: Promise<unknown>;
}

export async function backendPid(tx: Tx): Promise<number> {
  const result = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  return result.rows[0]?.pid ?? 0;
}

/** Retiene en otra conexión las filas o los candados que `take` tome, hasta soltarlos. */
export async function holdTransaction(take: (tx: Tx) => Promise<unknown>): Promise<Held> {
  const ready = deferred<number>();
  const release = deferred<void>();
  const done = getDb().transaction(async (tx) => {
    await take(tx);
    ready.resolve(await backendPid(tx));
    await release.promise;
  });
  void done.catch(ready.reject);
  return { pid: await ready.promise, release: () => release.resolve(), done };
}

/** Retiene la fila de la persona: quien le escriba algo a ella, o que la referencie, se detiene ahí. */
export function holdPerson(personId: string): Promise<Held> {
  return holdTransaction((tx) =>
    tx.select({ id: person.id }).from(person).where(eq(person.id, personId)).for("update"),
  );
}

/** Cuáles de esas personas puede tomar otra transacción ahora mismo: las retenidas no aparecen. */
export function freePersons(personIds: string[]): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const rows = await tx
      .select({ id: person.id })
      .from(person)
      .where(inArray(person.id, personIds))
      .for("update", { skipLocked: true });
    return rows.map((row) => row.id);
  });
}

/** Retiene la fila del término, como la retiene su cierre. */
export function holdTerm(termId: string): Promise<Held> {
  return holdTransaction((tx) =>
    tx.select({ id: term.id }).from(term).where(eq(term.id, termId)).for("update"),
  );
}

/** Deja un comando escrito y sin confirmar hasta soltarlo: fija cuál de los dos entra primero. */
export async function holdCommand(
  actor: Actor,
  command: (ctx: CommandContext) => Promise<unknown>,
): Promise<Held> {
  const ready = deferred<number>();
  const release = deferred<void>();
  const done = runCommand(actor, async (ctx) => {
    await command(ctx);
    ready.resolve(await backendPid(ctx.tx));
    await release.promise;
  });
  void done.catch(ready.reject);
  return { pid: await ready.promise, release: () => release.resolve(), done };
}

/** Cuántas conexiones esperan un candado de la transacción indicada, según PostgreSQL. */
export async function waitingOn(pid: number): Promise<number> {
  const result = await getDb().execute<{ n: number }>(sql`
    select count(*)::int as n from pg_stat_activity
    where datname = current_database() and ${pid} = any(pg_blocking_pids(pid))
  `);
  return result.rows[0]?.n ?? 0;
}

/**
 * Cuántas de las conexiones que esperan a la transacción indicada ya escribieron en `table`: quien
 * inserta, actualiza o borra retiene `RowExclusiveLock` sobre la tabla hasta confirmar. Dice qué hizo
 * un comando antes de pedir el candado en el que espera, sin tocar `src`.
 */
export async function waitingWithWritesTo(pid: number, table: string): Promise<number> {
  const result = await getDb().execute<{ n: number }>(sql`
    select count(*)::int as n
    from pg_locks as taken
    join pg_class as relation on relation.oid = taken.relation
    join pg_database as base on base.oid = taken.database
    where base.datname = current_database()
      and taken.locktype = 'relation' and taken.granted and taken.mode = 'RowExclusiveLock'
      and relation.relname = ${table}
      and ${pid} = any(pg_blocking_pids(taken.pid))
  `);
  return result.rows[0]?.n ?? 0;
}

/** Cuántas conexiones de esta base esperan un candado, de quien sea. */
export async function waitingForLock(): Promise<number> {
  const result = await getDb().execute<{ n: number }>(sql`
    select count(*)::int as n from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'
  `);
  return result.rows[0]?.n ?? 0;
}

/** Lanza sin esperar: si la prueba cae antes de recoger el resultado, el rechazo no queda suelto. */
export function launch<T>(running: Promise<T>): Promise<T> {
  void running.catch(() => undefined);
  return running;
}

/** Espera a que `count` conexiones hagan cola por un candado; `false` si `running` termina antes. */
export async function queuedForLock(count: number, running: Promise<unknown>): Promise<boolean> {
  const seen = { over: false, queued: false };
  const finish = () => {
    seen.over = true;
  };
  void running.then(finish, finish);
  await until(async () => {
    seen.queued = !seen.over && (await waitingForLock()) >= count;
    return seen.over || seen.queued;
  }, `Ninguna espera llegó a ${count} conexiones en cola por un candado`);
  return seen.queued;
}

async function until(check: () => Promise<boolean>, otherwise: string): Promise<void> {
  // Cuenta intentos y no milisegundos: hay pruebas que congelan `Date`.
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(otherwise);
}

/**
 * Fija el orden de dos comandos completos. Lanza el primero y espera a que se detenga en lo que
 * `held` retiene; lanza el segundo y espera a que haga cola; recién entonces suelta y devuelve cómo
 * terminó cada uno. Si el segundo termina sin esperar a nadie, falla: nada lo serializa con el primero.
 */
export async function firstThenSecond<A, B>(
  held: Held,
  first: () => Promise<A>,
  second: () => Promise<B>,
): Promise<[PromiseSettledResult<A>, PromiseSettledResult<B>]> {
  const running: Promise<unknown>[] = [];
  try {
    const firstRun = launch(first());
    running.push(firstRun);
    await until(
      async () => (await waitingOn(held.pid)) === 1,
      "El primer comando no llegó a esperar lo retenido",
    );
    const secondRun = launch(second());
    running.push(secondRun);
    const early: { outcome: string | null } = { outcome: null };
    void secondRun.then(
      () => {
        early.outcome = "ok";
      },
      (error: unknown) => {
        early.outcome = error instanceof Error ? error.message : String(error);
      },
    );
    await until(
      async () => early.outcome !== null || (await waitingForLock()) === 2,
      "El segundo comando no quedó esperando un candado",
    );
    if (early.outcome !== null) {
      throw new Error(`El segundo comando no esperó al primero: terminó con «${early.outcome}»`);
    }
    held.release();
    await held.done;
    return await Promise.allSettled([firstRun, secondRun]);
  } finally {
    held.release();
    await Promise.allSettled([held.done, ...running]);
  }
}

/**
 * Cómo termina `command` mientras `held` sigue retenido: «ok» o el mensaje de su error si no
 * necesitó nada de lo retenido, y «hizo cola» si PostgreSQL lo ve esperándolo. No espera tiempo: cada
 * vuelta es una consulta, y sale cuando el comando termina o cuando hace cola. Antes de volver suelta
 * `held` y espera a los dos.
 */
export async function whileHeld(held: Held, command: () => Promise<unknown>): Promise<string> {
  const settled: { outcome: string | null } = { outcome: null };
  const running = command().then(
    () => {
      settled.outcome = "ok";
    },
    (error: unknown) => {
      settled.outcome = error instanceof Error ? error.message : String(error);
    },
  );
  try {
    while (settled.outcome === null) {
      if ((await waitingOn(held.pid)) > 0) {
        return "hizo cola";
      }
    }
    return settled.outcome;
  } finally {
    held.release();
    await Promise.allSettled([held.done, running]);
  }
}

/**
 * `whileHeld` y, además, cómo terminó el comando una vez suelto `held`: para la prueba que quiere ver
 * que hizo cola y también con qué respondió después de volver a leer lo que el otro dejó escrito.
 */
export async function heldThenSettled<T>(
  held: Held,
  command: () => Promise<T>,
): Promise<{ during: string; after: PromiseSettledResult<T> }> {
  const settled: PromiseSettledResult<T>[] = [];
  const during = await whileHeld(held, async () => {
    settled.push(...(await Promise.allSettled([command()])));
  });
  // Si lo retenido no llegó a confirmar, no hubo cruce que mirar: que caiga con su error.
  await held.done;
  const [after] = settled;
  if (!after) {
    throw new Error("El comando no llegó a terminar");
  }
  return { during, after };
}

/**
 * Lanza `command`, espera a que se detenga en lo que `held` retiene, corre `meanwhile` en ese rato y
 * recién entonces suelta. Devuelve cómo terminó; si no llegó a esperar, falla.
 */
export async function queuedWhile<T>(
  held: Held,
  command: () => Promise<T>,
  meanwhile: () => unknown,
): Promise<PromiseSettledResult<T>> {
  const running = launch(command());
  try {
    await until(
      async () => (await waitingOn(held.pid)) === 1,
      "El comando no llegó a esperar lo retenido",
    );
    await meanwhile();
  } finally {
    held.release();
    await Promise.allSettled([held.done, running]);
  }
  await held.done;
  const [result] = await Promise.allSettled([running]);
  return result;
}

/** «ok» o el mensaje del error, con su causa: el del driver trae ahí lo que dijo PostgreSQL. */
export function outcome(result: PromiseSettledResult<unknown>): string {
  if (result.status === "fulfilled") {
    return "ok";
  }
  const error = result.reason as Error;
  const cause = error.cause instanceof Error ? ` <- ${error.cause.message}` : "";
  return `${error.message}${cause}`;
}

/** Con qué error cayó cada una de las que no entraron. */
export const rejectionsOf = (outcomes: PromiseSettledResult<unknown>[]): unknown[] =>
  outcomes.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
