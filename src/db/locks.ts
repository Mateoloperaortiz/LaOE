import { sql } from "drizzle-orm";
import type { Executor } from "./tx";

// Candados de Postgres que duran lo que la transacción que los pide: quien llega con la misma clave
// espera a que termine la primera.

export async function advisoryLock(tx: Executor, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/**
 * `advisoryLock` con la huella de 32 bits, para los candados que nacieron con ella: con otra, las
 * dos versiones que conviven durante un despliegue dejarían de esperarse.
 */
export async function shortAdvisoryLock(tx: Executor, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
}
