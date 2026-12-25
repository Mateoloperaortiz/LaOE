import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// CoreText registra por nombre PostScript. Dos instancias estáticas con el mismo nombre
// se ven iguales en iOS aunque Android respete los distintos pesos de sus contornos.
function face(file) {
  const font = readFileSync(new URL(`../assets/${file}`, import.meta.url));
  const tables = new Map();
  for (let i = 0; i < font.readUInt16BE(4); i++) {
    const entry = 12 + i * 16;
    tables.set(font.toString("ascii", entry, entry + 4), font.readUInt32BE(entry + 8));
  }
  const nameTable = tables.get("name");
  const storage = nameTable + font.readUInt16BE(nameTable + 4);
  for (let i = 0; i < font.readUInt16BE(nameTable + 2); i++) {
    const entry = nameTable + 6 + i * 12;
    if (font.readUInt16BE(entry) !== 3 || font.readUInt16BE(entry + 6) !== 6) continue;
    const start = storage + font.readUInt16BE(entry + 10);
    const bytes = font.subarray(start, start + font.readUInt16BE(entry + 8));
    return {
      name: new TextDecoder("utf-16be").decode(bytes),
      weight: font.readUInt16BE(tables.get("OS/2") + 4),
    };
  }
  throw new Error(`Falta el nombre PostScript en ${file}`);
}

test("regular, seminegrita y cartel registran las mismas caras distintas en iOS y Android", () => {
  assert.deepEqual(face("jakarta-regular.ttf"), { name: "PlusJakartaSans-Regular", weight: 400 });
  assert.deepEqual(face("jakarta-semibold.ttf"), { name: "PlusJakartaSans-SemiBold", weight: 600 });
  assert.deepEqual(face("sofia-numerals.ttf"), {
    name: "SofiaSansExtraCondensed-ExtraLight",
    weight: 200,
  });
  assert.deepEqual(face("sofia-black.ttf"), { name: "SofiaSansExtraCondensed-Black", weight: 900 });
});
