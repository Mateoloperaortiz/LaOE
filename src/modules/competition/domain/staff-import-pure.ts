import { sha256Hex } from "@/shared/lib/sha256";
import type { competitionSupport } from "../schema";
import type { Day } from "./schedule-pure";
import { cellWords, cleanCell, namedBases, trimCells } from "./sheet-pure";

// El personal de una jornada desde la hoja del GAP de la OE (ADR-101): tres columnas, Persona, Base y
// Función, pegadas desde la hoja de cálculo. La base va solo en la fila del líder y vale para las
// filas de abajo. Aquí se lee lo pegado, se resuelve cada base dentro de la jornada y cada nombre
// entre los miembros, y se calcula qué entra, qué sale y qué sigue. Entra la jornada completa o nada.

export const MAX_STAFF_TEXT = 30_000;

/** Las fichas y la hoja del GAP numeran las bases del viernes del 16 al 30. */
const SECOND_DAY_OFFSET = 15;
const MAX_SUGGESTIONS = 3;
const SUGGESTION_THRESHOLD = 0.5;

/** Las funciones de apoyo, en el orden en que se muestran. */
export const SUPPORT_ROLES = [
  "GRADER",
  "OVERSEER",
  "VAR",
] as const satisfies readonly (typeof competitionSupport.$inferSelect)["role"][];
export const STAFF_SHEET_ROLES = ["LEADER", ...SUPPORT_ROLES] as const;
/** El líder queda como `JUDGE` en `competition_staff`; los demás, como apoyo de la base. */
export type StaffSheetRole = (typeof STAFF_SHEET_ROLES)[number];

export type StaffSheetProblem =
  | { kind: "COLUMNS"; line: number }
  | { kind: "EXTRA_COLUMNS"; line: number }
  | { kind: "NO_BASE"; line: number }
  | { kind: "BASE"; line: number; base: string }
  | { kind: "BASE_OTHER_DAY"; line: number; base: number }
  | { kind: "ROLE"; line: number; role: string }
  | { kind: "NOT_FOUND"; line: number; name: string; suggestions: string[] }
  | { kind: "AMBIGUOUS"; line: number; name: string; options: string[] }
  | { kind: "INACTIVE"; line: number; name: string }
  | { kind: "LEADER_ON_LEAVE"; line: number; name: string }
  | { kind: "TWICE"; line: number; name: string; other: number }
  | { kind: "EMPTY" };

export interface StaffBase {
  id: string;
  day: Day;
  orderIndex: number;
  name: string;
}

/** Un miembro con el estado de su membresía: el líder tiene que ser `ACTIVE` u `HONORARY`; el apoyo
 *  puede estar además `ON_LEAVE` (ADR-102). */
interface StaffMember {
  id: string;
  fullName: string;
  status: string;
}

export interface StaffDirectory {
  /** Los miembros que pueden quedar en el personal: activos, honorarios o en licencia. */
  members: readonly StaffMember[];
  /** Por correo institucional en minúsculas, con cualquier estado, para decir por qué no entra. */
  byEmail: ReadonlyMap<string, StaffMember>;
}

type MatchKind = "EXACT" | "PARTIAL" | "EMAIL";

export interface ParsedStaffRow {
  line: number;
  baseId: string;
  role: StaffSheetRole;
  personId: string;
  /** Como viene en la hoja, sin espacios de más. */
  sheetName: string;
  /** Como está en la casa. */
  memberName: string;
  match: MatchKind;
}

/** Quién puede ser líder: tiene que poder entrar a registrar (ADR-051). */
const LEADER_STATUS_SET = new Set(["ACTIVE", "HONORARY"]);
/** Quién puede ser apoyo: el apoyo no da acceso, así que la licencia no estorba (ADR-102). */
export const SUPPORT_STATUSES = ["ACTIVE", "HONORARY", "ON_LEAVE"] as const;
const SUPPORT_STATUS_SET = new Set<string>(SUPPORT_STATUSES);

/** Si una membresía en ese estado admite esa función. */
export function canHoldStaffRole(role: StaffSheetRole, status: string): boolean {
  return (role === "LEADER" ? LEADER_STATUS_SET : SUPPORT_STATUS_SET).has(status);
}

// --- Lectura del texto ---------------------------------------------------------------------------

type Separator = "\t" | ";" | ",";

/** Las filas de lo pegado con un separador, respetando comillas («"…"», con «""» adentro): una celda
 *  con tabuladores o saltos de línea viene entre comillas desde la hoja. */
function rowsWith(text: string, separator: Separator): Array<{ line: number; cells: string[] }> {
  const rows: Array<{ line: number; cells: string[] }> = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    cells.push(cell);
    rows.push({ line: rowLine, cells });
    cells = [];
    cell = "";
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        if (char === "\n") line++;
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === separator) {
      cells.push(cell);
      cell = "";
    } else if (char === "\n") {
      endRow();
      line++;
      rowLine = line;
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell !== "" || cells.length > 0) endRow();
  return rows;
}

/** Un solo separador para todo el texto: el que deja más filas con tres celdas o más. Así un
 *  tabulador suelto dentro de un nombre no parte una fila separada por `;`. */
function detectSeparator(text: string): Separator {
  let best: Separator = "\t";
  let bestRows = -1;
  for (const separator of ["\t", ";", ","] as const) {
    const wide = rowsWith(text, separator).filter((row) => row.cells.length >= 3).length;
    if (wide > bestRows) {
      best = separator;
      bestRows = wide;
    }
  }
  return best;
}

/** Las filas con contenido, sin las celdas vacías del final (la hoja las agrega al copiar de más). */
export function splitStaffText(text: string): Array<{ line: number; cells: string[] }> {
  return rowsWith(text, detectSeparator(text))
    .map(({ line, cells }) => ({
      line,
      cells: trimCells(cells.map((cell) => cell.replace(/\s+/g, " ").trim())),
    }))
    .filter((row) => row.cells.length > 0);
}

// --- Funciones y bases ---------------------------------------------------------------------------

const ROLE_ALIASES: Record<string, StaffSheetRole> = {
  lider: "LEADER",
  lideres: "LEADER",
  "lider de base": "LEADER",
  "lideres de base": "LEADER",
  calificador: "GRADER",
  calificadora: "GRADER",
  calificadores: "GRADER",
  veedor: "OVERSEER",
  veedora: "OVERSEER",
  veedores: "OVERSEER",
  veedoras: "OVERSEER",
  var: "VAR",
};

/** La función de una celda: líder de base, calificador, veedor o VAR, con tildes, plurales y
 *  espacios como vengan. */
export function parseStaffRole(cell: string): StaffSheetRole | undefined {
  return ROLE_ALIASES[cellWords(cell)];
}

/** El número de una celda de base: «7» o «Base 7». */
function baseNumber(cell: string): number | undefined {
  const match = /^(?:base\s*)?(\d{1,2})$/i.exec(cleanCell(cell));
  return match?.[1] ? Number(match[1]) : undefined;
}

type DayBaseMatch = { kind: "OK"; base: StaffBase } | { kind: "OTHER_DAY" } | { kind: "MISSING" };

/** La base número `n` de la jornada: la que se llama «Base N» y si no, la del puesto N; el viernes, la
 *  del puesto N − 15, porque las fichas numeran del 16 al 30. Un número que solo existe en la otra
 *  jornada se reporta aparte, para que pegar el jueves en el viernes no pase. */
export function resolveDayBase(bases: readonly StaffBase[], day: Day, n: number): DayBaseMatch {
  const find = (which: Day) => {
    const own = bases.filter((base) => base.day === which);
    const position = which === 1 ? n : n - SECOND_DAY_OFFSET;
    return namedBases(own).get(n) ?? own.find((base) => base.orderIndex + 1 === position);
  };
  const base = find(day);
  if (base) return { kind: "OK", base };
  const elsewhere = day === 1 ? n > SECOND_DAY_OFFSET && find(2) : find(1);
  return { kind: elsewhere ? "OTHER_DAY" : "MISSING" };
}

/** Una celda con tabuladores escondidos que la hoja copia sin comillas corre la fila: el nombre queda
 *  seguido de celdas vacías antes de la base o la función. Si lo que sobra está vacío y la fila
 *  termina en una función, se vuelve a armar como Persona, Base y Función. */
function realign(cells: readonly string[]): readonly string[] {
  if (cells.length <= 3) return cells;
  const [person = "", ...rest] = cells;
  const role = rest.at(-1) ?? "";
  if (person === "" || !parseStaffRole(role)) return cells;
  const filled = rest.filter((cell) => cell !== "");
  if (filled.length === 1) return [person, "", role];
  const [base = ""] = filled;
  if (filled.length === 2 && baseNumber(base) !== undefined) return [person, base, role];
  return cells;
}

// --- Personas ------------------------------------------------------------------------------------

/** Las palabras de un nombre para comparar: sin mayúsculas, tildes, signos ni espacios de más. */
function nameWords(value: string): string[] {
  return cellWords(value).split(" ").filter(Boolean);
}

/** Si `short` aparece en orden dentro de `long`, palabra por palabra; una letra suelta de `short`
 *  vale como inicial. */
function inOrder(short: readonly string[], long: readonly string[]): boolean {
  let at = 0;
  for (const word of short) {
    while (
      at < long.length &&
      !(long[at] === word || (word.length === 1 && long[at]?.startsWith(word)))
    ) {
      at++;
    }
    if (at >= long.length) return false;
    at++;
  }
  return true;
}

/** Una coincidencia parcial: el nombre de la hoja y el de la casa coinciden en orden y a uno le
 *  sobran palabras, o trae iniciales. Exige al menos dos palabras de dos letras o más en el más
 *  corto, para que «Juan» no encuentre a cualquiera. */
function partialMatch(sheet: readonly string[], member: readonly string[]): boolean {
  const [short, long] = sheet.length <= member.length ? [sheet, member] : [member, sheet];
  if (short.filter((word) => word.length >= 2).length < 2) return false;
  return inOrder(short, long) || (short.length === long.length && inOrder(long, short));
}

function bigrams(value: string): string[] {
  return Array.from({ length: Math.max(value.length - 1, 0) }, (_, index) =>
    value.slice(index, index + 2),
  );
}

function dice(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const pool = [...b];
  let shared = 0;
  for (const item of a) {
    const at = pool.indexOf(item);
    if (at >= 0) {
      shared++;
      pool.splice(at, 1);
    }
  }
  return (2 * shared) / (a.length + b.length);
}

/** Qué tanto se parecen dos nombres: por pares de letras o por palabras, lo que dé más. Las palabras
 *  encuentran un nombre escrito en otro orden. */
function likeness(a: readonly string[], b: readonly string[]): number {
  return Math.max(dice(bigrams(a.join(" ")), bigrams(b.join(" "))), dice(a, b));
}

type PersonMatch =
  | { kind: MatchKind; member: StaffMember }
  | { kind: "NOT_FOUND"; suggestions: string[] }
  | { kind: "AMBIGUOUS"; options: string[] }
  | { kind: "INACTIVE"; name: string };

/** La persona de una celda: por correo institucional, por su nombre exacto o por una coincidencia
 *  parcial única. Si no, sugiere hasta tres nombres parecidos. */
export function resolvePerson(cell: string, directory: StaffDirectory): PersonMatch {
  const value = cleanCell(cell);
  if (value.includes("@")) {
    const member = directory.byEmail.get(value.toLowerCase());
    if (!member) return { kind: "NOT_FOUND", suggestions: [] };
    if (!SUPPORT_STATUS_SET.has(member.status)) return { kind: "INACTIVE", name: member.fullName };
    return { kind: "EMAIL", member };
  }
  const sheet = nameWords(value);
  const key = sheet.join(" ");
  const candidates = directory.members.map((member) => ({
    member,
    words: nameWords(member.fullName),
  }));
  const exact = candidates.filter((item) => item.words.join(" ") === key);
  if (exact.length === 1 && exact[0]) return { kind: "EXACT", member: exact[0].member };
  if (exact.length > 1) {
    return { kind: "AMBIGUOUS", options: exact.map((item) => item.member.fullName) };
  }
  const partial = candidates.filter((item) => partialMatch(sheet, item.words));
  if (partial.length === 1 && partial[0]) return { kind: "PARTIAL", member: partial[0].member };
  if (partial.length > 1) {
    return {
      kind: "AMBIGUOUS",
      options: partial.slice(0, MAX_SUGGESTIONS).map((item) => item.member.fullName),
    };
  }
  const suggestions = candidates
    .map((item) => ({ name: item.member.fullName, score: likeness(sheet, item.words) }))
    .filter((item) => item.score >= SUGGESTION_THRESHOLD)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "es"))
    .slice(0, MAX_SUGGESTIONS)
    .map((item) => item.name);
  return { kind: "NOT_FOUND", suggestions };
}

// --- La hoja -------------------------------------------------------------------------------------

/** La primera fila puede ser el encabezado («Persona», «Base», «Función»); si se copió desde más
 *  arriba, lo de antes del encabezado (el título de la hoja) no cuenta. */
function headerIndex(rows: ReadonlyArray<{ cells: string[] }>): number {
  return rows
    .slice(0, 5)
    .findIndex(
      (row) =>
        ["persona", "nombre"].includes(cellWords(row.cells[0] ?? "")) &&
        ["funcion", "rol"].includes(cellWords(row.cells[2] ?? "")),
    );
}

/** Una fila con el número de su base: propio o el que venía bajando. */
function readStaffRow(
  line: number,
  cells: { person: string; role: string; base: number },
  day: Day,
  bases: readonly StaffBase[],
  directory: StaffDirectory,
): ParsedStaffRow | StaffSheetProblem {
  const { person, base } = cells;
  const role = parseStaffRole(cells.role);
  if (!role) return { kind: "ROLE", line, role: cleanCell(cells.role) };
  const found = resolveDayBase(bases, day, base);
  if (found.kind === "OTHER_DAY") return { kind: "BASE_OTHER_DAY", line, base };
  if (found.kind === "MISSING") return { kind: "BASE", line, base: String(base) };
  const match = resolvePerson(person, directory);
  switch (match.kind) {
    case "NOT_FOUND":
    case "AMBIGUOUS":
      return { line, name: person, ...match };
    case "INACTIVE":
      return { kind: "INACTIVE", line, name: match.name };
  }
  const { member } = match;
  if (!canHoldStaffRole(role, member.status)) {
    return { kind: "LEADER_ON_LEAVE", line, name: member.fullName };
  }
  return {
    line,
    baseId: found.base.id,
    role,
    personId: member.id,
    sheetName: person,
    memberName: member.fullName,
    match: match.kind,
  };
}

/** Lee la hoja pegada de una jornada. Devuelve las filas resueltas o, si algo no cuadra, todos los
 *  problemas con su línea. */
export function parseStaffSheet(
  text: string,
  day: Day,
  bases: readonly StaffBase[],
  directory: StaffDirectory,
): { rows: ParsedStaffRow[] | null; problems: StaffSheetProblem[] } {
  const problems: StaffSheetProblem[] = [];
  const rows: ParsedStaffRow[] = [];
  const seen = new Map<string, number>();
  const all = splitStaffText(text);
  let carried: number | null = null;
  for (const { line, cells: raw } of all.slice(headerIndex(all) + 1)) {
    const cells = realign(raw);
    const [personCell = "", baseCell = "", role = ""] = cells;
    const person = cleanCell(personCell);
    const ownBase = baseNumber(baseCell);
    // Sin persona o con un total («64»), la fila se salta; otra cosa en la base («COLCHONCITO») corta
    // la que venía bajando.
    if (person === "" || (/^\d+$/.test(person) && role === "")) {
      carried = ownBase ?? (baseCell === "" && person === "" ? carried : null);
      continue;
    }
    if (role === "") {
      problems.push({ kind: "COLUMNS", line });
      continue;
    }
    if (cells.length > 3) {
      problems.push({ kind: "EXTRA_COLUMNS", line });
      continue;
    }
    if (baseCell !== "") carried = ownBase ?? null;
    if (carried === null) {
      problems.push(
        baseCell === ""
          ? { kind: "NO_BASE", line }
          : { kind: "BASE", line, base: cleanCell(baseCell) },
      );
      continue;
    }
    const row = readStaffRow(line, { person, role, base: carried }, day, bases, directory);
    if ("kind" in row) {
      problems.push(row);
      continue;
    }
    const other = seen.get(row.personId);
    if (other !== undefined) {
      problems.push({ kind: "TWICE", line, name: row.memberName, other });
      continue;
    }
    seen.set(row.personId, line);
    rows.push(row);
  }
  if (rows.length === 0 && problems.length === 0) problems.push({ kind: "EMPTY" });
  return problems.length > 0 ? { rows: null, problems } : { rows, problems };
}

// --- Qué cambia ----------------------------------------------------------------------------------

/** Una fila vigente de la jornada: un juez (`STAFF`) o alguien del apoyo (`SUPPORT`). */
export interface CurrentStaffRow {
  table: "STAFF" | "SUPPORT";
  id: string;
  baseId: string;
  personId: string;
  role: StaffSheetRole;
}

export interface DesiredStaffRow {
  baseId: string;
  personId: string;
  role: StaffSheetRole;
}

const rowKey = (row: DesiredStaffRow) => `${row.baseId}:${row.personId}:${row.role}`;

export interface StaffPlan {
  keep: CurrentStaffRow[];
  add: DesiredStaffRow[];
  remove: CurrentStaffRow[];
}

/** Qué sigue, qué entra y qué sale de la jornada. Cambiar de función en la misma base es salir y
 *  entrar; lo que sigue conserva su fila. */
export function planStaffChanges(
  current: readonly CurrentStaffRow[],
  desired: readonly DesiredStaffRow[],
): StaffPlan {
  const wanted = new Set(desired.map(rowKey));
  const existing = new Set(current.map(rowKey));
  return {
    keep: current.filter((row) => wanted.has(rowKey(row))),
    add: desired.filter((row) => !existing.has(rowKey(row))),
    remove: current.filter((row) => !wanted.has(rowKey(row))),
  };
}

/** La huella de una revisión: la jornada, lo que pide la hoja y lo que había. Si algo de eso cambia
 *  entre revisar y guardar, la casa vuelve a mostrar la revisión en lugar de guardar. */
export function staffPlanFingerprint(
  day: Day,
  desired: readonly DesiredStaffRow[],
  current: readonly CurrentStaffRow[],
): string {
  const sorted = (items: string[]) => [...items].sort();
  const payload = JSON.stringify({
    day,
    desired: sorted(desired.map(rowKey)),
    current: sorted(current.map((row) => `${row.table}:${row.id}:${rowKey(row)}`)),
  });
  return sha256Hex(payload);
}

/** Los avisos que no bloquean: una base de la jornada sin líder o con más de uno. */
type LeaderWarning =
  | { kind: "NO_LEADER"; baseId: string }
  | { kind: "MANY_LEADERS"; baseId: string; n: number };

export function leaderWarnings(
  dayBases: ReadonlyArray<Pick<StaffBase, "id">>,
  desired: readonly DesiredStaffRow[],
): LeaderWarning[] {
  return dayBases.flatMap((base): LeaderWarning[] => {
    const leaders = desired.filter((row) => row.baseId === base.id && row.role === "LEADER");
    if (leaders.length === 0) return [{ kind: "NO_LEADER", baseId: base.id }];
    if (leaders.length > 1) return [{ kind: "MANY_LEADERS", baseId: base.id, n: leaders.length }];
    return [];
  });
}
