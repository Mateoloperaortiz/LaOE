import { stripAccents } from "@/shared/lib/accents";
import type { NumberedTeam } from "./team-pure";

// Lo que comparten los lectores de hojas pegadas de The Games: partir el texto en filas y celdas,
// comparar celdas y reconocer equipos y bases. Sin I/O.

/** El texto de una celda como se muestra: sin comillas de la hoja y sin espacios de más. */
export function cleanCell(value: string): string {
  return value
    .trim()
    .replace(/^"(.*)"$/s, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** La clave para comparar nombres: sin mayúsculas, tildes ni espacios de más. */
export function teamKey(value: string): string {
  return stripAccents(cleanCell(value)).toLowerCase();
}

/** Las palabras de una celda para comparar: sin mayúsculas, tildes ni signos. */
export function cellWords(value: string): string {
  return teamKey(value)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Las celdas de una fila pegada: por tabulador, que es lo que da la hoja, o por `;` o `,`. */
function splitLine(line: string): string[] {
  const separator = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
  return line.split(separator).map((cell) => cell.trim());
}

/** Quita las celdas vacías del final: la hoja las agrega al copiar una selección más ancha. */
export function trimCells(cells: readonly string[]): string[] {
  return cells.slice(0, cells.findLastIndex((cell) => cell !== "") + 1);
}

/** Las filas con contenido de un texto pegado, con su número de línea. */
export function sheetRows(text: string): Array<{ line: number; cells: string[] }> {
  return text
    .split(/\r?\n/)
    .flatMap((raw, index) =>
      raw.trim() === "" ? [] : [{ line: index + 1, cells: trimCells(splitLine(raw)) }],
    );
}

/** Las bases que se llaman «Base N», por número; un número repetido no cuenta. */
export function namedBases<T extends { name: string }>(bases: readonly T[]): Map<number, T> {
  const named = bases.flatMap((base) => {
    const match = /^base\s+(\d+)(?:$|\s)/i.exec(base.name.trim());
    return match?.[1] ? [{ number: Number(match[1]), base }] : [];
  });
  return new Map(
    named
      .filter((item) => named.filter((other) => other.number === item.number).length === 1)
      .map((item) => [item.number, item.base]),
  );
}

/** El equipo de una celda: por número («7» o «Equipo 7») o por nombre. */
export function resolveTeam(
  cell: string,
  teams: readonly NumberedTeam[],
): NumberedTeam | undefined {
  const match = /^(?:equipo\s*)?(\d{1,2})$/i.exec(cleanCell(cell));
  if (match?.[1]) return teams.find((team) => team.number === Number(match[1]));
  const key = teamKey(cell);
  return teams.find((team) => teamKey(team.name) === key);
}
