import { type NumberedTeam, resolveTeam } from "./captains-pure";
import { teamLabel } from "./public-team-pure";
import {
  RUBRIC_MAX_SCORE,
  RUBRIC_MIN_SCORE,
  type RubricCriterion,
  type RubricLevel,
  rubricLevel,
} from "./rubric-pure";
import { cleanTeamName, sheetRows, teamKey } from "./schedule-import-pure";

// Las notas de los jurados de The Challenge (ADR-103), sin I/O. Cada jurado califica por aparte con la
// rúbrica; aquí se lee la tabla que se pega de un jurado y se ordena a los equipos con el promedio de
// cada criterio. Las notas no dan puntos: el podio lo pone la Dirección (ADR-100).

export const MAX_JURY_TEXT = 20_000;
export const MAX_JUDGE_NAME = 60;
/** Los puntos del podio de The Challenge, del primero al tercero. */
export const PODIUM_POINTS = [2000, 1000, 500] as const;

export type JuryProblem =
  | { kind: "TEAM"; line: number; team: string }
  | { kind: "MISSING"; line: number }
  | { kind: "SCORE"; line: number; score: string }
  | { kind: "TWICE"; line: number; team: string; other: number }
  | { kind: "EMPTY" };

interface JuryRow {
  teamId: string;
  scores: number[];
}

/** Una celda con un número: entero o con decimales, con punto o coma. */
function cellNumber(cell: string): number | undefined {
  const value = cell.trim().replace(",", ".");
  return /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : undefined;
}

/** Una fila de la tabla; `null` si no califica a un equipo y se salta. */
function readJuryRow(
  line: number,
  cells: readonly string[],
  teams: readonly NumberedTeam[],
  count: number,
): { team: NumberedTeam; scores: number[] } | JuryProblem | null {
  const [first = "", ...rest] = cells.map(cleanTeamName);
  if (first === "" || teamKey(first).startsWith("promedio")) return null;
  const numbers = rest.flatMap((cell) => {
    const value = cellNumber(cell);
    return value === undefined ? [] : [{ cell, value }];
  });
  const team = resolveTeam(first, teams);
  // Un título, un encabezado o la fila de pesos no traen las notas completas.
  if (!team) return numbers.length >= count ? { kind: "TEAM", line, team: first } : null;
  if (numbers.length < count) {
    // Un equipo sin calificar trae a lo sumo el total en 0 de la hoja.
    return numbers.every(({ value }) => value === 0) ? null : { kind: "MISSING", line };
  }
  const scores = numbers.slice(0, count);
  const wrong = scores.find(
    ({ value }) => !Number.isInteger(value) || value < RUBRIC_MIN_SCORE || value > RUBRIC_MAX_SCORE,
  );
  if (wrong) return { kind: "SCORE", line, score: wrong.cell };
  return { team, scores: scores.map(({ value }) => value) };
}

/** Lee la tabla pegada de un jurado: la plantilla o la hoja «Consolidado» de la OE tal cual. Las notas
 *  son las primeras `count` celdas numéricas de cada equipo; el total, el nivel y los `#REF!` se
 *  ignoran. Entra la tabla completa o nada. */
export function parseJurySheet(
  text: string,
  teams: readonly NumberedTeam[],
  count: number,
): { rows: JuryRow[] | null; problems: JuryProblem[] } {
  const problems: JuryProblem[] = [];
  const rows: JuryRow[] = [];
  const seen = new Map<string, number>();
  for (const { line, cells } of sheetRows(text)) {
    const row = readJuryRow(line, cells, teams, count);
    if (!row) continue;
    if ("kind" in row) {
      problems.push(row);
      continue;
    }
    const { team, scores } = row;
    const other = seen.get(team.id);
    if (other !== undefined) {
      problems.push({ kind: "TWICE", line, team: teamLabel(team), other });
      continue;
    }
    seen.set(team.id, line);
    rows.push({ teamId: team.id, scores });
  }
  if (rows.length === 0 && problems.length === 0) problems.push({ kind: "EMPTY" });
  return problems.length > 0 ? { rows: null, problems } : { rows, problems };
}

export interface JuryTeamResult {
  teamId: string;
  /** El promedio de cada criterio entre los jurados que calificaron al equipo. */
  averages: number[] | null;
  /** De 0 a 100, con los pesos llevados a 100 como en la rúbrica. */
  total: number | null;
  level: RubricLevel | null;
  judges: number;
  /** Los empates comparten puesto: 1, 1, 3. Sin notas, `null`. */
  rank: number | null;
  tied: boolean;
}

const sameTotal = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** El orden de los equipos con las notas de todos los jurados, de mayor a menor total. */
export function juryRanking(
  criteria: readonly Pick<RubricCriterion, "weight">[],
  teamIds: readonly string[],
  scores: ReadonlyArray<{ teamId: string; scores: readonly number[] }>,
): JuryTeamResult[] {
  const totalWeight = criteria.reduce((sum, criterion) => sum + criterion.weight, 0);
  const results = teamIds.map((teamId): JuryTeamResult => {
    const own = scores.filter((row) => row.teamId === teamId);
    if (own.length === 0 || totalWeight <= 0) {
      return {
        teamId,
        averages: null,
        total: null,
        level: null,
        judges: 0,
        rank: null,
        tied: false,
      };
    }
    const averages = criteria.map(
      (_, index) => own.reduce((sum, row) => sum + (row.scores[index] ?? 0), 0) / own.length,
    );
    const weighted = criteria.reduce(
      (sum, criterion, index) => sum + (averages[index] ?? 0) * criterion.weight,
      0,
    );
    const total = (weighted * 100) / (RUBRIC_MAX_SCORE * totalWeight);
    return {
      teamId,
      averages,
      total,
      level: rubricLevel(total),
      judges: own.length,
      rank: null,
      tied: false,
    };
  });
  const graded = results
    .filter((result): result is JuryTeamResult & { total: number } => result.total !== null)
    .sort((a, b) => b.total - a.total);
  for (const [index, result] of graded.entries()) {
    const previous = graded[index - 1];
    result.rank = previous && sameTotal(previous.total, result.total) ? previous.rank : index + 1;
    result.tied = graded.some((other) => other !== result && sameTotal(other.total, result.total));
  }
  const ungraded = results.filter((result) => result.total === null);
  return [...graded, ...ungraded];
}

/** Si un empate toca el podio: lo decide la organización. */
export function podiumTie(ranking: readonly JuryTeamResult[]): boolean {
  return ranking.some(
    (result) => result.tied && result.rank !== null && result.rank <= PODIUM_POINTS.length,
  );
}
