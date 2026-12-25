// Posiciones de The Games sin I/O (ADR-089): se suman desde el libro de puntos y nunca se guardan.
// La general suma además los puntos de apuestas de cada equipo (ADR-104). No hay desempate: quien
// empata en el total comparte el puesto (1, 2, 2, 4) y el orden visual sigue el número del equipo.

import type { Day } from "./schedule-pure";
import type { Outcome } from "./scoring-pure";

type StandingsScope = "overall" | Day;

interface StandingsTeam {
  id: string;
  number: number;
  name: string;
  color: string | null;
  active: boolean;
}

interface PointRow {
  teamId: string;
  day: Day;
  points: number;
}

interface ResultRow {
  day: Day;
  teamAId: string;
  teamBId: string;
  outcome: Outcome;
}

export interface StandingRow {
  rank: number;
  teamId: string;
  number: number;
  name: string;
  color: string | null;
  points: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
}

function inScope(day: Day, scope: StandingsScope): boolean {
  return scope === "overall" || scope === day;
}

function emptyRow({ id, number, name, color }: StandingsTeam): StandingRow {
  return {
    rank: 0,
    teamId: id,
    number,
    name,
    color,
    points: 0,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
  };
}

function countResult(row: StandingRow, outcome: Outcome, won: Outcome): void {
  row.played += 1;
  if (outcome === "DRAW") row.draws += 1;
  else if (outcome === won) row.wins += 1;
  else row.losses += 1;
}

/** Tabla de un alcance: general, jornada 1 o jornada 2. Los equipos retirados no aparecen. `credits`
 *  son los puntos de apuestas de cada equipo, y solo cuentan en la general. */
export function computeStandings(
  teams: readonly StandingsTeam[],
  points: readonly PointRow[],
  results: readonly ResultRow[],
  scope: StandingsScope,
  credits: ReadonlyMap<string, number> = new Map(),
): StandingRow[] {
  const rows = new Map(
    teams.filter((team) => team.active).map((team) => [team.id, emptyRow(team)]),
  );
  const addPoints = (teamId: string, amount: number) => {
    const row = rows.get(teamId);
    if (row) row.points += amount;
  };
  for (const entry of points) {
    if (inScope(entry.day, scope)) addPoints(entry.teamId, entry.points);
  }
  if (scope === "overall") {
    for (const [teamId, balance] of credits) addPoints(teamId, balance);
  }
  for (const { teamAId, teamBId, outcome } of results.filter((row) => inScope(row.day, scope))) {
    const a = rows.get(teamAId);
    const b = rows.get(teamBId);
    if (a) countResult(a, outcome, "A_WIN");
    if (b) countResult(b, outcome, "B_WIN");
  }
  const sorted = [...rows.values()].sort((x, y) => y.points - x.points || x.number - y.number);
  let previous: StandingRow | undefined;
  sorted.forEach((row, index) => {
    row.rank = previous && previous.points === row.points ? previous.rank : index + 1;
    previous = row;
  });
  return sorted;
}
