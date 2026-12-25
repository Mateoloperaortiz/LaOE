import { stripAccents } from "@/shared/lib/accents";

// La hoja de rotaciones de la OE (ADR-094): una fila por equipo y rotación con Equipo, Rotación,
// Base y Rival, pegada desde la hoja de cálculo. Aquí solo se lee y se comprueba que sea coherente;
// qué equipo y qué base de la competencia es cada nombre lo resuelve el comando.

export const MAX_SHEET_LENGTH = 200_000;
const MAX_NUMBER = 99;

export type SheetProblem =
  | { kind: "COLUMNS"; line: number }
  | { kind: "ROTATION"; line: number }
  | { kind: "BASE"; line: number }
  | { kind: "SELF_MATCH"; line: number; team: string }
  | { kind: "TEAM_TWICE"; line: number; team: string; rotation: number }
  | { kind: "BASE_TWICE"; line: number; base: number; rotation: number }
  | { kind: "MISSING_ROTATION"; rotation: number }
  | { kind: "EMPTY" };

interface SheetTeam {
  key: string;
  name: string;
}

interface SheetMatchup {
  base: number;
  /** Claves de equipo; `a` es el que aparece antes en la hoja. */
  a: string;
  b: string;
}

export interface ScheduleSheet {
  /** En el orden en que aparecen: primero la columna Equipo y después los que solo son rivales. */
  teams: SheetTeam[];
  /** El número de la primera rotación: la hoja puede seguir la numeración de la jornada anterior. */
  firstRotation: number;
  /** La rotación `firstRotation + i` está en la posición i. */
  rotations: SheetMatchup[][];
  /** Los números de base que usa la hoja, de menor a mayor. */
  bases: number[];
}

/** El nombre como se muestra: sin comillas de la hoja y sin espacios de más. */
export function cleanTeamName(value: string): string {
  return value
    .trim()
    .replace(/^"(.*)"$/s, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** La clave para comparar nombres: sin mayúsculas, tildes ni espacios de más. */
export function teamKey(value: string): string {
  return stripAccents(cleanTeamName(value)).toLowerCase();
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

function numberIn(value: string, pattern: RegExp): number | null {
  const match = pattern.exec(cleanTeamName(value));
  if (!match?.[1]) return null;
  const parsed = Number(match[1]);
  return parsed >= 1 && parsed <= MAX_NUMBER ? parsed : null;
}

interface Row {
  line: number;
  team: string;
  rival: string;
  rotation: number;
  base: number;
}

function readRow(line: number, cells: readonly string[]): Row | SheetProblem[] {
  const [team = "", rotationCell = "", baseCell = "", rival = ""] = cells.map(cleanTeamName);
  if (team === "" || rival === "") return [{ kind: "COLUMNS", line }];
  const rotation = numberIn(rotationCell, /^(\d+)$/);
  const base = numberIn(baseCell, /^(?:base\s*)?(\d+)$/i);
  if (rotation === null || base === null) {
    const problems: SheetProblem[] = [];
    if (rotation === null) problems.push({ kind: "ROTATION", line });
    if (base === null) problems.push({ kind: "BASE", line });
    return problems;
  }
  if (teamKey(team) === teamKey(rival)) return [{ kind: "SELF_MATCH", line, team }];
  return { line, team, rival, rotation, base };
}

/** Una rotación en construcción: qué juega cada equipo y qué enfrentamiento hay en cada base. */
interface RotationDraft {
  slots: Map<string, { base: number; other: string }>;
  bases: Map<number, SheetMatchup>;
}

/** Pone una fila en su rotación, o dice con qué fila anterior choca. */
function placeRow(
  { slots, bases }: RotationDraft,
  row: Row,
  names: ReadonlyMap<string, string>,
): SheetProblem | null {
  const { line, rotation, base } = row;
  const team = teamKey(row.team);
  const rival = teamKey(row.rival);
  const busy = (key: string, other: string) => {
    const slot = slots.get(key);
    return slot !== undefined && (slot.base !== base || slot.other !== other);
  };
  const clash = busy(team, rival) ? team : busy(rival, team) ? rival : null;
  if (clash !== null)
    return { kind: "TEAM_TWICE", line, team: names.get(clash) ?? clash, rotation };
  const current = bases.get(base);
  const pair = [team, rival];
  if (current && !(pair.includes(current.a) && pair.includes(current.b))) {
    return { kind: "BASE_TWICE", line, base, rotation };
  }
  slots.set(team, { base, other: rival });
  slots.set(rival, { base, other: team });
  if (!current) bases.set(base, { base, a: team, b: rival });
  return null;
}

/** Las filas de la hoja y los problemas de cada una por separado. */
function readRows(text: string): { rows: Row[]; problems: SheetProblem[] } {
  const problems: SheetProblem[] = [];
  const rows: Row[] = [];
  for (const [index, { line, cells }] of sheetRows(text).entries()) {
    // La primera fila puede ser el encabezado: no trae número de rotación.
    if (index === 0 && !/\d/.test(cells[1] ?? "")) continue;
    const row = readRow(line, cells);
    if (Array.isArray(row)) problems.push(...row);
    else rows.push(row);
  }
  if (rows.length === 0 && problems.length === 0) problems.push({ kind: "EMPTY" });
  return { rows, problems };
}

/** Lee la hoja pegada. Devuelve el calendario o, si algo no cuadra, todos los problemas con su línea. */
export function parseScheduleSheet(text: string): {
  sheet: ScheduleSheet | null;
  problems: SheetProblem[];
} {
  const { rows, problems } = readRows(text);
  const names = new Map<string, string>();
  for (const name of [...rows.map((row) => row.team), ...rows.map((row) => row.rival)]) {
    if (!names.has(teamKey(name))) names.set(teamKey(name), name);
  }

  const drafts = new Map<number, RotationDraft>();
  for (const row of rows) {
    const draft = drafts.get(row.rotation) ?? { slots: new Map(), bases: new Map() };
    drafts.set(row.rotation, draft);
    const problem = placeRow(draft, row, names);
    if (problem) problems.push(problem);
  }

  const first = drafts.size > 0 ? Math.min(...drafts.keys()) : 1;
  const last = Math.max(0, ...drafts.keys());
  for (let rotation = first; rotation <= last; rotation++) {
    if (!drafts.has(rotation)) problems.push({ kind: "MISSING_ROTATION", rotation });
  }
  if (problems.length > 0) return { sheet: null, problems };

  const order = [...names.keys()];
  const rotations = Array.from({ length: last - first + 1 }, (_, index) =>
    [...(drafts.get(first + index)?.bases.values() ?? [])]
      .map(({ base, a, b }) =>
        order.indexOf(a) <= order.indexOf(b) ? { base, a, b } : { base, a: b, b: a },
      )
      .sort((x, y) => x.base - y.base),
  );
  return {
    sheet: {
      teams: [...names].map(([key, name]) => ({ key, name })),
      firstRotation: first,
      rotations,
      bases: [...new Set(rotations.flat().map((matchup) => matchup.base))].sort((x, y) => x - y),
    },
    problems,
  };
}
