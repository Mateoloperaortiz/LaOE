import { and, eq } from "drizzle-orm";
import { GET as exportCsv } from "@/app/api/export/[tipo]/route";
import { getDb } from "@/db/client";
import { auditLog } from "@/modules/system/schema";

/** Pide por su ruta el CSV de un recurso del admin; `query` es lo que la pantalla traía en la URL. */
export function requestExport(key: string, query = ""): Promise<Response> {
  return exportCsv(new Request(`http://localhost/api/export/${key}${query && `?${query}`}`), {
    params: Promise.resolve({ tipo: key }),
  });
}

/** Quién se llevó ese CSV y cuántas filas dice la auditoría que llevaba. */
export function exportAudits(key: string) {
  return getDb()
    .select({ actorId: auditLog.actorId, after: auditLog.after })
    .from(auditLog)
    .where(and(eq(auditLog.action, "export.csv"), eq(auditLog.entityId, key)));
}
