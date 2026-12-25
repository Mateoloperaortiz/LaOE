import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { logger } from "@/shared/log";

type DatabaseStatus =
  | { ok: true; version: string; latencyMs: number }
  | { ok: false; error: "database_unavailable" };

/**
 * Comprueba la base con una consulta trivial y devuelve su versión. Si no responde, vuelve un valor
 * fijo: esto lo lee cualquiera por `/api/health`, y el error de conexión nombra el host o el
 * usuario. El detalle va al registro, que se lo quita (ADR-121).
 */
export async function checkDatabase(): Promise<DatabaseStatus> {
  const startedAt = performance.now();
  try {
    const result = await getDb().execute<{ version: string }>(sql`select version() as version`);
    const version = result.rows[0]?.version ?? "unknown";
    return { ok: true, version, latencyMs: Math.round(performance.now() - startedAt) };
  } catch (error) {
    logger.error({ err: error }, "la salud no pudo consultar la base");
    return { ok: false, error: "database_unavailable" };
  }
}
