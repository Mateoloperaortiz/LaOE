import type { PoolClient } from "pg";
import { getDb } from "@/db/client";

/**
 * Corre `work` a la vez en tantas conexiones del pool. Se piden todas antes de devolver ninguna: así son
 * distintas y el pool abre las que le falten.
 */
export async function onConnections<T>(
  connections: number,
  work: (client: PoolClient) => Promise<T>,
): Promise<T[]> {
  const pool = getDb().$client;
  const clients = await Promise.all(Array.from({ length: connections }, () => pool.connect()));
  try {
    return await Promise.all(clients.map(work));
  } finally {
    for (const client of clients) {
      client.release();
    }
  }
}

/**
 * Deja abiertas y listas `connections` conexiones del pool. Una prueba de solicitudes simultáneas lo
 * llama antes de lanzarlas: con una sola conexión abierta, la segunda solicitud gasta su arranque
 * abriendo la suya, la primera confirma antes de que la otra lea y la carrera que la prueba nombra no
 * llega a darse (la prueba pasa aunque falte el candado).
 */
export async function warmPool(connections = 4): Promise<void> {
  await onConnections(connections, (client) => client.query("select 1"));
}
