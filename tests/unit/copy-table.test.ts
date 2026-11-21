import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tList } from "@/shared/copy";
import { COPY_SOURCE } from "../../scripts/lib/copy";

// La tabla de docs/14 es la que leen GH, comunicaciones y la junta: una fila fuera de su tabla no se
// ve como tabla, y un dueño sin leyenda no dice a quién preguntar. El generador lee igual cualquier
// línea que empiece por «| T-», así que esto solo lo detecta una prueba del documento.
const lines = readFileSync(COPY_SOURCE, "utf8").split("\n");
// Filas sueltas anteriores a la revisión del 20 de noviembre de 2026, que no la tocaron: quedan
// anotadas para corregirse aparte. Una fila suelta nueva hace fallar la prueba.
const KNOWN_LOOSE = ["T-2206", "T-2325", "T-2340", "T-2344"];

describe("tabla de textos", () => {
  it("cada fila de texto sigue a otra fila o al encabezado de su tabla", () => {
    const loose: string[] = [];
    for (const [index, line] of lines.entries()) {
      if (!line.startsWith("| T-")) continue;
      const previous = lines[index - 1] ?? "";
      const code = line.slice(2).split(" ")[0] ?? "";
      if (
        !previous.startsWith("| T-") &&
        !/^\|\s*-{3,}/.test(previous) &&
        !KNOWN_LOOSE.includes(code)
      )
        loose.push(code);
    }
    expect(loose).toEqual([]);
  });

  it("cada dueño de un texto está en la leyenda de dueños", () => {
    const legend = lines.find((line) => line.startsWith("Dueños:")) ?? "";
    const named = new Set([...legend.matchAll(/\*\*([^*]+)\*\*/g)].map((match) => match[1]));
    const missing = new Set<string>();
    for (const line of lines) {
      if (!line.startsWith("| T-")) continue;
      const owner =
        line
          .slice(1, -1)
          .split(/(?<!\\)\|/)[3]
          ?.trim() ?? "";
      for (const part of owner.split(" y ")) if (!named.has(part)) missing.add(part);
    }
    expect([...missing]).toEqual([]);
  });

  it("los títulos de los avisos de los avales caben en el título de un push (40 caracteres)", () => {
    const titles = [
      tList("T-5156")[0],
      tList("T-5156")[2],
      ...tList("T-5162"),
      tList("T-5175")[0],
      tList("T-5175")[1],
      tList("T-5179")[0],
      tList("T-5179")[1],
      tList("T-5193")[0],
      tList("T-5193")[1],
      ...tList("T-5201").slice(0, 4),
    ];
    expect(titles.filter((title) => title.length > 40)).toEqual([]);
  });
});
