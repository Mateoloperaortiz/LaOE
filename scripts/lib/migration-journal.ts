import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/** Una entrada de `meta/_journal.json`, con el hash que el migrador le calcula a su archivo. */
type JournalMigration = { tag: string; when: number; hash: string };

/** Una fila de la tabla de migraciones: el migrador guarda en `created_at` el `when` de la entrada. */
export type AppliedMigration = { createdAt: number; hash: string };

/** Dónde registra el migrador lo aplicado; sin nada, el esquema y la tabla que Drizzle usa por defecto. */
export type MigrationRegistry = { migrationsSchema?: string; migrationsTable?: string };

/** Las filas de la tabla de migraciones. En una base vacía la tabla todavía no existe: no hay ninguna, y no la crea. */
export async function readAppliedMigrations(
  db: Pick<NodePgDatabase, "execute">,
  { migrationsSchema = "drizzle", migrationsTable = "__drizzle_migrations" }: MigrationRegistry,
): Promise<AppliedMigration[]> {
  const exists = await db.execute(
    sql`select 1 from pg_tables where schemaname = ${migrationsSchema} and tablename = ${migrationsTable}`,
  );
  if (exists.rows.length === 0) {
    return [];
  }
  const table = sql`${sql.identifier(migrationsSchema)}.${sql.identifier(migrationsTable)}`;
  const applied = await db.execute<{ hash: string; created_at: string | null }>(
    sql`select hash, created_at from ${table}`,
  );
  return applied.rows.map((row) => ({ hash: row.hash, createdAt: Number(row.created_at) }));
}

/** Las entradas del diario de una carpeta, leídas con el mismo lector que usa el migrador. */
export function readJournalMigrations(migrationsFolder: string): JournalMigration[] {
  const journal: { entries: { tag: string; when: number }[] } = JSON.parse(
    readFileSync(`${migrationsFolder}/meta/_journal.json`, "utf8"),
  );
  const files = readMigrationFiles({ migrationsFolder });
  return journal.entries.map(({ tag, when }, index) => ({
    tag,
    when,
    hash: files[index]?.hash ?? "",
  }));
}

/**
 * Las entradas del diario sin fila (`missing`) y las que solo tienen una con otro hash (`changed`).
 * Se emparejan por la marca de tiempo, que es lo único que mira el migrador; el hash desempata, y cada
 * fila sirve para una sola entrada.
 */
function pairJournalWithApplied(
  journal: JournalMigration[],
  applied: AppliedMigration[],
): { missing: JournalMigration[]; changed: JournalMigration[] } {
  const freeHashes = new Map<number, string[]>();
  for (const row of applied) {
    freeHashes.set(row.createdAt, [...(freeHashes.get(row.createdAt) ?? []), row.hash]);
  }

  // Primero las que coinciden del todo: una entrada intacta no pierde su fila con otra de su misma marca.
  const pending: JournalMigration[] = [];
  for (const entry of journal) {
    const hashes = freeHashes.get(entry.when) ?? [];
    const at = hashes.indexOf(entry.hash);
    if (at >= 0) {
      hashes.splice(at, 1);
    } else {
      pending.push(entry);
    }
  }

  const missing: JournalMigration[] = [];
  const changed: JournalMigration[] = [];
  for (const entry of pending) {
    const sameMark = freeHashes.get(entry.when)?.shift();
    (sameMark === undefined ? missing : changed).push(entry);
  }
  return { missing, changed };
}

/**
 * Compara el diario con lo que la base tiene registrado (ADR-117) y devuelve los `tag` de las entradas
 * sin registro (`missing`) y de las aplicadas cuyo archivo cambió después (`changed`).
 */
export function compareJournalWithApplied(
  journal: JournalMigration[],
  applied: AppliedMigration[],
): { missing: string[]; changed: string[] } {
  const { missing, changed } = pairJournalWithApplied(journal, applied);
  return { missing: missing.map((entry) => entry.tag), changed: changed.map((entry) => entry.tag) };
}

/** La mayor marca registrada, la de la fila que el migrador lee para decidir. `null` sin registros. */
export function lastAppliedMark(applied: AppliedMigration[]): number | null {
  return applied.reduce<number | null>(
    (last, row) => (last === null || row.createdAt > last ? row.createdAt : last),
    null,
  );
}

/**
 * Los `tag` de las entradas sin registro que el migrador no va a aplicar: las de una marca menor o
 * igual a la de la última aplicada. Las otras sin registro son las pendientes, que sí aplica. Con
 * esto `db:release` decide antes de migrar; en una base sin registros no hay ninguna.
 */
export function findSkippedByMigrator(
  journal: JournalMigration[],
  applied: AppliedMigration[],
): string[] {
  const last = lastAppliedMark(applied);
  if (last === null) {
    return [];
  }
  return pairJournalWithApplied(journal, applied)
    .missing.filter((entry) => entry.when <= last)
    .map((entry) => entry.tag);
}
