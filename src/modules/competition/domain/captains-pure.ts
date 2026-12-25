import { teamLabel } from "./public-team-pure";
import { cleanTeamName, sheetRows, teamKey } from "./schedule-import-pure";

// Los capitanes de la hoja de inscripción de la OE (ADR-095): tres columnas, Equipo, Nombre y
// Celular, pegadas desde la hoja de cálculo. Aquí se leen, se resuelve cada equipo contra los de la
// competencia y se comprueba que todo cuadre. Una fila con más columnas se rechaza: la hoja completa
// trae cédula y datos de salud, que la casa no guarda.

export const MAX_CAPTAINS_TEXT = 20_000;
const MAX_CAPTAINS_PER_TEAM = 2;
const MAX_CAPTAIN_NAME = 80;

export type CaptainsProblem =
  | { kind: "COLUMNS"; line: number }
  | { kind: "EXTRA_COLUMNS"; line: number }
  | { kind: "TEAM"; line: number; team: string }
  | { kind: "NAME"; line: number }
  | { kind: "PHONE"; line: number }
  | { kind: "TOO_MANY"; line: number; team: string }
  | { kind: "EMPTY" };

export interface NumberedTeam {
  id: string;
  number: number;
  name: string;
}

interface ParsedCaptain {
  teamId: string;
  /** 1 o 2, en el orden de la hoja. */
  position: number;
  name: string;
  /** Diez dígitos, o `null` si la hoja no lo trae. */
  phone: string | null;
}

/** El celular en diez dígitos, sin signos ni el 57 del país; `null` si viene vacío y `undefined` si
 *  no es un número de diez dígitos. */
export function normalizePhone(value: string): string | null | undefined {
  if (value.trim() === "") return null;
  let digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("57")) digits = digits.slice(2);
  return /^\d{10}$/.test(digits) ? digits : undefined;
}

/** El equipo de una celda: por número («7» o «Equipo 7») o por nombre. */
export function resolveTeam(
  cell: string,
  teams: readonly NumberedTeam[],
): NumberedTeam | undefined {
  const match = /^(?:equipo\s*)?(\d{1,2})$/i.exec(cleanTeamName(cell));
  if (match?.[1]) return teams.find((team) => team.number === Number(match[1]));
  const key = teamKey(cell);
  return teams.find((team) => teamKey(team.name) === key);
}

function readCaptain(
  line: number,
  cells: readonly string[],
  teams: readonly NumberedTeam[],
): { team: NumberedTeam; name: string; phone: string | null } | CaptainsProblem {
  const [teamCell = "", nameCell = "", phoneCell = ""] = cells;
  if (cells.length > 3) return { kind: "EXTRA_COLUMNS", line };
  const name = cleanTeamName(nameCell);
  if (cleanTeamName(teamCell) === "" || name === "") return { kind: "COLUMNS", line };
  const team = resolveTeam(teamCell, teams);
  if (!team) return { kind: "TEAM", line, team: cleanTeamName(teamCell) };
  if (name.length > MAX_CAPTAIN_NAME) return { kind: "NAME", line };
  const phone = normalizePhone(phoneCell);
  if (phone === undefined) return { kind: "PHONE", line };
  return { team, name, phone };
}

/** Lee la hoja pegada. Devuelve los capitanes o, si algo no cuadra, todos los problemas con su
 *  línea: entra la hoja completa o nada. */
export function parseCaptainsSheet(
  text: string,
  teams: readonly NumberedTeam[],
): { captains: ParsedCaptain[] | null; problems: CaptainsProblem[] } {
  const problems: CaptainsProblem[] = [];
  const captains: ParsedCaptain[] = [];
  const perTeam = new Map<string, number>();
  for (const [index, { line, cells }] of sheetRows(text).entries()) {
    // La primera fila puede ser el encabezado: dice «Equipo» y no trae un celular.
    if (index === 0 && teamKey(cells[0] ?? "") === "equipo" && !/\d/.test(cells[2] ?? "")) continue;
    const row = readCaptain(line, cells, teams);
    if ("kind" in row) {
      problems.push(row);
      continue;
    }
    const { team, name, phone } = row;
    const position = (perTeam.get(team.id) ?? 0) + 1;
    perTeam.set(team.id, position);
    if (position > MAX_CAPTAINS_PER_TEAM) {
      problems.push({ kind: "TOO_MANY", line, team: teamLabel(team) });
      continue;
    }
    captains.push({ teamId: team.id, position, name, phone });
  }
  if (captains.length === 0 && problems.length === 0) problems.push({ kind: "EMPTY" });
  return problems.length > 0 ? { captains: null, problems } : { captains, problems };
}
