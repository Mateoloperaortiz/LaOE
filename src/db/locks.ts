import { sql } from "drizzle-orm";
import type { Executor } from "./tx";

// Candados de Postgres que duran lo que la transacción que los pide: quien llega con la misma clave
// espera a que termine la primera.

/** Toma el candado de `key`. */
export async function advisoryLock(tx: Executor, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/**
 * Lo mismo, con la huella de 32 bits. Es la de los candados que nacieron con ella: con otra huella,
 * las dos versiones que conviven durante un despliegue dejarían de esperarse.
 */
export async function shortAdvisoryLock(tx: Executor, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
}
