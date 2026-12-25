import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sourcePaths } from "../helpers/ratchet";

// Solo `ledger.ts` inserta en `point_entry` (ADR-119). Un juego que insertara por su cuenta
// funcionaría igual y ninguna prueba de conducta lo notaría: por eso esta prueba lee el código.

const LEDGER = "src/modules/participation/domain/ledger.ts";
/** Un insert a la tabla, también partido en varias líneas o con el argumento en su propio renglón. */
const INSERT = /\.insert\(\s*pointEntry\s*,?\s*\)/;

const SOURCES = sourcePaths("src");

describe("quién escribe en el ledger", () => {
  it("solo el libro inserta en point_entry: ningún juego ni otro dominio lo hace por su cuenta", () => {
    const writers = SOURCES.filter((file) => INSERT.test(readFileSync(file, "utf8")));
    expect(writers).toEqual([LEDGER]);
  });

  it("la búsqueda recorre los juegos y reconoce el insert de una línea y el partido", () => {
    expect(SOURCES).toEqual(
      expect.arrayContaining([
        "src/modules/participation/domain/wordle.ts",
        "src/modules/participation/domain/game2048.ts",
        "src/modules/participation/domain/sudoku.ts",
        "src/modules/participation/domain/panal.ts",
      ]),
    );
    expect(INSERT.test("await ctx.tx.insert(pointEntry).values({})")).toBe(true);
    expect(INSERT.test("await ctx.tx\n    .insert(\n      pointEntry,\n    )")).toBe(true);
    expect(INSERT.test("await ctx.tx\n    .insert(pointEntry)\n    .values({})")).toBe(true);
    expect(INSERT.test("ctx.tx.select().from(pointEntry)")).toBe(false);
  });
});
