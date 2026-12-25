import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { verifyReviewSession } from "../../scripts/lib/board-review-environment";
import {
  copyMigrations,
  dropSchema,
  removeMigrations,
  tablesIn,
  writeJournal,
} from "../helpers/skipped-migration";

// Comprueba contra PostgreSQL que `junta:ensayo abrir` detecta migraciones pendientes o cambio de
// revisión y se detiene sin migrar la base de la sesión.
const SCHEMA = "board_review_guard_test";

describe("verificación al abrir una sesión de la Junta", () => {
  let folder = "";

  beforeEach(async () => {
    await dropSchema(SCHEMA);
    folder = copyMigrations();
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
    removeMigrations(folder);
  });

  afterAll(async () => {
    await dropSchema(SCHEMA);
    await closeDb();
  });

  it("pasa con la misma revisión y el diario al día, y se detiene sin migrar si hay una migración pendiente o cambió la revisión", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("Falta DATABASE_URL en integración");
    writeJournal(folder, 2);
    await migrate(getDb(), { migrationsFolder: folder, migrationsSchema: SCHEMA });

    const verify = (currentRevision: string) =>
      verifyReviewSession({
        sessionRevision: "95cf0803aaaa",
        currentRevision,
        databaseUrl,
        migrationsFolder: folder,
        migrationsSchema: SCHEMA,
      });

    await expect(verify("95cf0803aaaa")).resolves.toBeUndefined();
    await expect(verify("a432336abbbb")).rejects.toThrow(/95cf0803aaaa.*a432336abbbb.*preparar/);

    writeJournal(folder, 4);
    await expect(verify("95cf0803aaaa")).rejects.toThrow(/0003_nueva.*preparar/);
    expect(await tablesIn(SCHEMA)).toEqual(["__drizzle_migrations", "primera", "tercera"]);
  });
});
