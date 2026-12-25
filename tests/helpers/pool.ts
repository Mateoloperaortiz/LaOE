import type { PoolClient } from "pg";
import { getDb } from "@/db/client";

/**
 * Se piden todas las conexiones antes de devolver ninguna: así son distintas y el pool abre las que
 * le falten.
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
 * Las pruebas de solicitudes simultáneas lo llaman antes de lanzarlas. Con una sola conexión
 * abierta, la primera confirma mientras la segunda abre la suya: la carrera no llega a darse y la
 * prueba pasa aunque falte el candado.
 */
export async function warmPool(connections = 4): Promise<void> {
  await onConnections(connections, (client) => client.query("select 1"));
}
