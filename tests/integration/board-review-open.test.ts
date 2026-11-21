import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { verifyReviewSession } from "../../scripts/lib/board-review-environment";

// Comprueba contra PostgreSQL que `junta:ensayo abrir` detecta migraciones pendientes o cambio de
// revisión y se detiene sin migrar la base de la sesión.
const FIXTURE = fileURLToPath(new URL("../fixtures/skipped-migration/", import.meta.url));
const SCHEMA = "board_review_guard_test";
const journal: { entries: { tag: string }[] } = JSON.parse(
  readFileSync(join(FIXTURE, "meta/_journal.json"), "utf8"),
);

describe("verificación al abrir una sesión de la Junta", () => {
  let folder = "";
  const dropSchema = () =>
    getDb().execute(sql`drop schema if exists ${sql.identifier(SCHEMA)} cascade`);

  function writeJournal(count: number): void {
    const entries = journal.entries.slice(0, count);
    writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  }

  async function tables(): Promise<string[]> {
    const result = await getDb().execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = ${SCHEMA} order by table_name`,
    );
    return result.rows.map((row) => row.table_name);
  }

  beforeEach(async () => {
    await dropSchema();
    folder = mkdtempSync(join(tmpdir(), "board-review-guard-"));
    cpSync(FIXTURE, folder, { recursive: true });
    for (const file of readdirSync(folder)) {
      if (!file.endsWith(".sql")) continue;
      const target = join(folder, file);
      writeFileSync(
        target,
        readFileSync(target, "utf8").replaceAll('"release_guard_test"', `"${SCHEMA}"`),
      );
    }
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  afterAll(async () => {
    await dropSchema();
    await closeDb();
  });

  it("pasa con la misma revisión y el diario al día, y se detiene sin migrar si hay una migración pendiente o cambió la revisión", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("Falta DATABASE_URL en integración");
    writeJournal(2);
    await migrate(getDb(), { migrationsFolder: folder, migrationsSchema: SCHEMA });

    await expect(
      verifyReviewSession({
        sessionRevision: "95cf0803aaaa",
        currentRevision: "95cf0803aaaa",
        databaseUrl,
        migrationsFolder: folder,
        migrationsSchema: SCHEMA,
      }),
    ).resolves.toBeUndefined();

    // Si el código avanzó a otra revisión, se detiene y remite a `preparar`.
    await expect(
      verifyReviewSession({
        sessionRevision: "95cf0803aaaa",
        currentRevision: "a432336abbbb",
        databaseUrl,
        migrationsFolder: folder,
        migrationsSchema: SCHEMA,
      }),
    ).rejects.toThrow(/95cf0803aaaa.*a432336abbbb.*preparar/);

    // Si aparece una migración nueva en el diario, se detiene sin aplicarla.
    writeJournal(4);
    await expect(
      verifyReviewSession({
        sessionRevision: "95cf0803aaaa",
        currentRevision: "95cf0803aaaa",
        databaseUrl,
        migrationsFolder: folder,
        migrationsSchema: SCHEMA,
      }),
    ).rejects.toThrow(/0003_nueva.*preparar/);
    expect(await tables()).toEqual(["__drizzle_migrations", "primera", "tercera"]);
  });
});
