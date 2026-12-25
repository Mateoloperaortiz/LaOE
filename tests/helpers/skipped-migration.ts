import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

const FIXTURE = fileURLToPath(new URL("../fixtures/skipped-migration/", import.meta.url));
const journal: { entries: { tag: string }[] } = JSON.parse(
  readFileSync(join(FIXTURE, "meta/_journal.json"), "utf8"),
);

export const dropSchema = (schema: string) =>
  getDb().execute(sql`drop schema if exists ${sql.identifier(schema)} cascade`);

/** Las tablas que hay en el esquema, por nombre. */
export async function tablesIn(schema: string): Promise<string[]> {
  const result = await getDb().execute<{ table_name: string }>(
    sql`select table_name from information_schema.tables where table_schema = ${schema} order by table_name`,
  );
  return result.rows.map((row) => row.table_name);
}

/** Una copia de la carpeta de migraciones de mentira, que la prueba puede editar. */
export function copyMigrations(): string {
  const folder = mkdtempSync(join(tmpdir(), "skipped-migration-"));
  cpSync(FIXTURE, folder, { recursive: true });
  return folder;
}

export const removeMigrations = (folder: string) =>
  rmSync(folder, { recursive: true, force: true });

/** Deja en el diario las primeras `count` entradas de la carpeta de mentira, menos la de `without`. */
export function writeJournal(folder: string, count: number, without?: string): void {
  const entries = journal.entries.slice(0, count).filter((entry) => entry.tag !== without);
  writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
}
