import { and, isNotNull, lt } from "drizzle-orm";
import { getDb } from "@/db/client";
import { SYSTEM_ACTOR } from "@/db/tx";
import { DAY_MS } from "@/shared/lib/dates-pure";
import { outbox } from "../schema";
import { readConfigNow, setConfigAs } from "./config";

// Depuración del outbox procesado y verificación de la copia externa (ADR-023).

const OUTBOX_RETENTION_MS = 30 * DAY_MS;
const BACKUP_MAX_AGE_MS = 35 * DAY_MS;

export async function pruneOutbox(now = new Date()): Promise<number> {
  const deleted = await getDb()
    .delete(outbox)
    .where(
      and(
        isNotNull(outbox.processedAt),
        lt(outbox.processedAt, new Date(now.getTime() - OUTBOX_RETENTION_MS)),
      ),
    )
    .returning({ id: outbox.id });
  return deleted.length;
}

interface BackupStatus {
  ok: boolean;
  checkedAt: string;
  lastRunAt: string | null;
  message: string;
}

function backupMessage(lastRunAt: string | null, ok: boolean): string {
  if (!lastRunAt) return "Todavía no hay ninguna copia externa registrada";
  return ok
    ? "La última copia externa tiene menos de 35 días"
    : "La última copia externa tiene más de 35 días";
}

/** Sale de la marca del servicio backup y no del control diario guardado en `backup.status`. */
export async function getBackupStatus(now = new Date()): Promise<BackupStatus> {
  const lastRunAt = await readConfigNow("backup.lastRunAt");
  const age = lastRunAt ? now.getTime() - new Date(lastRunAt).getTime() : Number.POSITIVE_INFINITY;
  const ok = age <= BACKUP_MAX_AGE_MS;
  return {
    ok,
    checkedAt: now.toISOString(),
    lastRunAt,
    message: backupMessage(lastRunAt, ok),
  };
}

/** Control diario auditado: conserva su snapshot sin condicionar la lectura del tablero. */
export async function checkBackup(now = new Date()): Promise<BackupStatus> {
  const status = await getBackupStatus(now);
  await setConfigAs(SYSTEM_ACTOR, "backup.status", status);
  return status;
}
