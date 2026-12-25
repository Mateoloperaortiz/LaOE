// Calendario de The Games sin I/O (ADR-089): quién juega contra quién, en qué base y en qué
// rotación, más el validador de un calendario ya cargado y los mapas de calor.
//
// Con 2n equipos y n bases por jornada, cada rotación ocupa las n bases y hace jugar a todos. Los
// equipos se nombran por su número de siembra (1..2n) y se parten en dos mitades: A_i = i+1 y
// B_k = 2n−k, con i, k ∈ Z_n.
// - Jornada 1: A_i contra B_(i+r) en la base (2i+r) mod n. La rotación 1 queda 1–2n, 2–(2n−1)…
// - Jornada 2: todos contra todos dentro de cada mitad, desde un starter de Z_n con dos adders
//   complementarios (un par de cuadrados de Room que se reparten las celdas). Los dos equipos que
//   quedan libres en cada rotación, uno por mitad, se enfrentan entre sí en la base r.
// Así cada equipo pasa una vez por cada base de cada jornada, y entre las dos se repite a lo sumo un
// rival por equipo: con n rotaciones el jueves la revancha es inevitable (2n partidos, 2n−1 rivales);
// con menos, la mitad B se desplaza R1 posiciones y no hay ninguna.

export type Day = 1 | 2;

/** Un enfrentamiento por siembra: `a` y `b` son números de equipo (1..2n); `base` es 0..n−1. */
export interface SeedPairing {
  base: number;
  a: number;
  b: number;
}

/** Un starter de Z_n (pares que cubren Z_n∖{0} con todas las diferencias) y sus dos adders. */
interface StarterAdders {
  starter: ReadonlyArray<readonly [number, number]>;
  addersA: readonly number[];
  addersB: readonly number[];
}

/** La construcción de 15 bases y 30 equipos, verificada el 2026-09-23. */
export const STARTER_ADDERS_15: StarterAdders = {
  starter: [
    [1, 2],
    [3, 5],
    [4, 10],
    [6, 14],
    [7, 11],
    [8, 13],
    [9, 12],
  ],
  addersA: [3, 10, 7, 12, 6, 2, 5],
  addersB: [8, 14, 9, 1, 4, 11, 13],
};

function mod(value: number, n: number): number {
  return ((value % n) + n) % n;
}

function assertBaseCount(n: number): void {
  if (!Number.isInteger(n) || n < 3 || n % 2 === 0) {
    throw new RangeError(`El calendario necesita un número impar de bases (3 o más); llegó ${n}.`);
  }
}

function assertRotations(rotations: number, n: number): void {
  if (!Number.isInteger(rotations) || rotations < 1 || rotations > n) {
    throw new RangeError(`Las rotaciones de una jornada van de 1 a ${n}; llegó ${rotations}.`);
  }
}

const seedA = (i: number) => i + 1;
const seedB = (k: number, n: number) => 2 * n - k;

/** Jornada 1: la mitad A contra la mitad B, sembrada 1–2n en la primera rotación. */
export function dayOneRounds(n: number, rotations = n): SeedPairing[][] {
  assertBaseCount(n);
  assertRotations(rotations, n);
  const rounds: SeedPairing[][] = [];
  for (let r = 0; r < rotations; r++) {
    const round: SeedPairing[] = [];
    for (let i = 0; i < n; i++) {
      round.push({ base: mod(2 * i + r, n), a: seedA(i), b: seedB(mod(i + r, n), n) });
    }
    rounds.push(round.sort((x, y) => x.base - y.base));
  }
  return rounds;
}

/** Jornada 2: todos contra todos dentro de cada mitad; `dayOneRotations` evita las revanchas. */
export function dayTwoRounds(
  n: number,
  dayOneRotations: number,
  rotations = n,
  construction: StarterAdders | null = n === 15 ? STARTER_ADDERS_15 : findStarterAdders(n),
): SeedPairing[][] {
  assertBaseCount(n);
  assertRotations(rotations, n);
  assertRotations(dayOneRotations, n);
  if (!construction) {
    throw new RangeError(
      `No hay construcción automática para ${n} bases: el calendario va a mano.`,
    );
  }
  const shift = mod(dayOneRotations, n);
  const { starter, addersA, addersB } = construction;
  const rounds: SeedPairing[][] = [];
  for (let r = 0; r < rotations; r++) {
    const round: SeedPairing[] = [];
    starter.forEach(([s, t], k) => {
      round.push({
        base: mod(r + (addersA[k] ?? 0), n),
        a: seedA(mod(s + r, n)),
        b: seedA(mod(t + r, n)),
      });
      round.push({
        base: mod(r + (addersB[k] ?? 0), n),
        a: seedB(mod(s + r + shift, n), n),
        b: seedB(mod(t + r + shift, n), n),
      });
    });
    round.push({ base: r, a: seedA(r), b: seedB(mod(r + shift, n), n) });
    rounds.push(round.sort((x, y) => x.base - y.base));
  }
  return rounds;
}

/** Las dos jornadas completas para 2n equipos y n bases por jornada. */
export function buildSeedSchedule(
  n: number,
  rotations: { day1: number; day2: number },
): Record<Day, SeedPairing[][]> {
  return {
    1: dayOneRounds(n, rotations.day1),
    2: dayTwoRounds(n, rotations.day1, rotations.day2),
  };
}

function differenceClass(value: number, n: number): number {
  const d = mod(value, n);
  return Math.min(d, n - d);
}

/** Todos los adders de un starter: cada par {s,t} va a la columna r+α y cada equipo cae en columnas
 *  distintas de la del cruce (0). Devuelve los conjuntos de valores como máscara de bits. */
function addersOf(
  starter: ReadonlyArray<readonly [number, number]>,
  n: number,
  limit: number,
): Map<number, number[]> {
  const found = new Map<number, number[]>();
  const chosen: number[] = [];
  const usedValues = new Set<number>();
  const usedColumns = new Set<number>([0]);
  const visit = (k: number): void => {
    if (found.size >= limit) return;
    const pair = starter[k];
    if (!pair) {
      const mask = chosen.reduce((acc, v) => acc | (1 << v), 0);
      if (!found.has(mask)) found.set(mask, [...chosen]);
      return;
    }
    const [s, t] = pair;
    for (let v = 1; v < n; v++) {
      if (usedValues.has(v)) continue;
      const c1 = mod(v - s, n);
      const c2 = mod(v - t, n);
      if (c1 === c2 || usedColumns.has(c1) || usedColumns.has(c2)) continue;
      usedValues.add(v);
      usedColumns.add(c1);
      usedColumns.add(c2);
      chosen.push(v);
      visit(k + 1);
      chosen.pop();
      usedValues.delete(v);
      usedColumns.delete(c1);
      usedColumns.delete(c2);
    }
  };
  visit(0);
  return found;
}

/** Busca un starter de Z_n con dos adders complementarios. `null` si no hay (n = 9, por ejemplo). */
export function findStarterAdders(n: number): StarterAdders | null {
  assertBaseCount(n);
  if (n > 29) return null;
  const full = ((1 << n) - 1) & ~1;
  const half = (n - 1) / 2;
  let result: StarterAdders | null = null;
  const pairs: Array<[number, number]> = [];
  const usedClass = new Set<number>();
  const visit = (remaining: number[]): void => {
    if (result) return;
    const [p, ...rest] = remaining;
    if (p === undefined) {
      const adders = addersOf(pairs, n, 5000);
      for (const [mask, addersA] of adders) {
        const addersB = adders.get(full & ~mask);
        if (addersB) {
          result = { starter: pairs.map(([s, t]) => [s, t] as const), addersA, addersB };
          return;
        }
      }
      return;
    }
    for (let j = 0; j < rest.length; j++) {
      const q = rest[j] as number;
      const c = differenceClass(q - p, n);
      if (usedClass.has(c)) continue;
      usedClass.add(c);
      pairs.push([p, q]);
      visit(rest.filter((_, index) => index !== j));
      pairs.pop();
      usedClass.delete(c);
      if (result) return;
    }
  };
  if (half >= 1) visit(Array.from({ length: n - 1 }, (_, i) => i + 1));
  return result;
}

// --- Validación de un calendario cargado --------------------------------------------------------

interface ScheduleTeam {
  id: string;
  number: number;
  active: boolean;
}

interface ScheduleBase {
  id: string;
  day: Day;
}

interface ScheduleMatchup {
  id?: string;
  baseId: string;
  teamAId: string;
  teamBId: string;
}

export interface ScheduleRotation {
  id?: string;
  day: Day;
  number: number;
  matchups: readonly ScheduleMatchup[];
}

/** Los errores bloquean guardar; las advertencias piden confirmar. Repetir base en la jornada es
 *  error: cada equipo juega todas las bases (ADR-093). */
export type ScheduleIssue =
  | { kind: "SELF_MATCH"; rotation: number; day: Day; teamId: string }
  | { kind: "TEAM_TWICE_IN_ROTATION"; rotation: number; day: Day; teamId: string }
  | { kind: "BASE_TWICE_IN_ROTATION"; rotation: number; day: Day; baseId: string }
  | { kind: "BASE_OF_OTHER_DAY"; rotation: number; day: Day; baseId: string }
  | { kind: "UNKNOWN_TEAM"; rotation: number; day: Day; teamId: string }
  | { kind: "WITHDRAWN_TEAM"; rotation: number; day: Day; teamId: string }
  | { kind: "REPEATED_PAIR"; teamAId: string; teamBId: string; times: number }
  | { kind: "BASE_REPEATED_IN_DAY"; day: Day; teamId: string; baseId: string; times: number }
  | { kind: "TEAM_IDLE"; rotation: number; day: Day; teamId: string };

export const SCHEDULE_ERROR_KINDS = [
  "SELF_MATCH",
  "TEAM_TWICE_IN_ROTATION",
  "BASE_TWICE_IN_ROTATION",
  "BASE_OF_OTHER_DAY",
  "UNKNOWN_TEAM",
  "WITHDRAWN_TEAM",
  "BASE_REPEATED_IN_DAY",
] as const satisfies ReadonlyArray<ScheduleIssue["kind"]>;

/** Todos los tipos, en el orden de sus textos (T-2841). */
export const SCHEDULE_ISSUE_KINDS = [
  "SELF_MATCH",
  "TEAM_TWICE_IN_ROTATION",
  "BASE_TWICE_IN_ROTATION",
  "BASE_OF_OTHER_DAY",
  "UNKNOWN_TEAM",
  "WITHDRAWN_TEAM",
  "REPEATED_PAIR",
  "BASE_REPEATED_IN_DAY",
  "TEAM_IDLE",
] as const satisfies ReadonlyArray<ScheduleIssue["kind"]>;

export interface ScheduleReport {
  errors: ScheduleIssue[];
  warnings: ScheduleIssue[];
}

/** Clave de `pairCounts` para dos equipos, en cualquier orden. */
export function pairCountKey(x: string, y: string): string {
  return x < y ? `${x}|${y}` : `${y}|${x}`;
}

/** Los errores de una rotación, en el orden de sus enfrentamientos. */
function rotationErrors(
  { day, number: rotation, matchups }: ScheduleRotation,
  teamById: ReadonlyMap<string, ScheduleTeam>,
  baseById: ReadonlyMap<string, ScheduleBase>,
): ScheduleIssue[] {
  const errors: ScheduleIssue[] = [];
  const playing = new Set<string>();
  const usedBases = new Set<string>();
  for (const { baseId, teamAId, teamBId } of matchups) {
    if (teamAId === teamBId) errors.push({ kind: "SELF_MATCH", rotation, day, teamId: teamAId });
    if (usedBases.has(baseId)) {
      errors.push({ kind: "BASE_TWICE_IN_ROTATION", rotation, day, baseId });
    }
    usedBases.add(baseId);
    if (baseById.get(baseId)?.day !== day) {
      errors.push({ kind: "BASE_OF_OTHER_DAY", rotation, day, baseId });
    }
    for (const teamId of new Set([teamAId, teamBId])) {
      const team = teamById.get(teamId);
      if (!team) errors.push({ kind: "UNKNOWN_TEAM", rotation, day, teamId });
      else if (!team.active) errors.push({ kind: "WITHDRAWN_TEAM", rotation, day, teamId });
      if (playing.has(teamId)) {
        errors.push({ kind: "TEAM_TWICE_IN_ROTATION", rotation, day, teamId });
      }
      playing.add(teamId);
    }
  }
  return errors;
}

function idleTeams(
  { day, number: rotation, matchups }: ScheduleRotation,
  teams: readonly ScheduleTeam[],
): ScheduleIssue[] {
  const playing = new Set(matchups.flatMap(({ teamAId, teamBId }) => [teamAId, teamBId]));
  return teams
    .filter((team) => team.active && !playing.has(team.id))
    .map((team) => ({ kind: "TEAM_IDLE", rotation, day, teamId: team.id }));
}

/** Los equipos que pasan más de una vez por la misma base en una jornada. */
function repeatedVisits(rotations: readonly ScheduleRotation[]): ScheduleIssue[] {
  const visits = new Map<string, { day: Day; teamId: string; baseId: string; times: number }>();
  for (const { day, matchups } of rotations) {
    for (const { baseId, teamAId, teamBId } of matchups) {
      for (const teamId of new Set([teamAId, teamBId])) {
        const key = `${day}|${teamId}|${baseId}`;
        const visit = visits.get(key) ?? { day, teamId, baseId, times: 0 };
        visits.set(key, visit);
        visit.times++;
      }
    }
  }
  return [...visits.values()]
    .filter((visit) => visit.times > 1)
    .map((visit) => ({ kind: "BASE_REPEATED_IN_DAY", ...visit }));
}

/** Los pares de equipos que se cruzan más de una vez. */
function repeatedPairs(rotations: readonly ScheduleRotation[]): ScheduleIssue[] {
  return [...pairCounts(rotations)].flatMap(([key, times]): ScheduleIssue[] => {
    if (times < 2) return [];
    const [teamAId = "", teamBId = ""] = key.split("|");
    return [{ kind: "REPEATED_PAIR", teamAId, teamBId, times }];
  });
}

/** Revisa un calendario completo: errores por rotación y advertencias entre rotaciones. */
export function validateSchedule(
  rotations: readonly ScheduleRotation[],
  teams: readonly ScheduleTeam[],
  bases: readonly ScheduleBase[],
): ScheduleReport {
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const baseById = new Map(bases.map((base) => [base.id, base]));
  const ordered = [...rotations].sort((x, y) => x.day - y.day || x.number - y.number);
  return {
    errors: [
      ...ordered.flatMap((rotation) => rotationErrors(rotation, teamById, baseById)),
      ...repeatedVisits(ordered),
    ],
    warnings: [
      ...ordered.flatMap((rotation) => idleTeams(rotation, teams)),
      ...repeatedPairs(ordered),
    ],
  };
}

/** Lo que `after` trae y `before` no: un calendario que ya venía con problemas no los repite. */
export function newIssues(before: ScheduleReport, after: ScheduleReport): ScheduleReport {
  const added = (known: readonly ScheduleIssue[], issues: readonly ScheduleIssue[]) => {
    const keys = new Set(known.map((issue) => JSON.stringify(issue)));
    return issues.filter((issue) => !keys.has(JSON.stringify(issue)));
  };
  return {
    errors: added(before.errors, after.errors),
    warnings: added(before.warnings, after.warnings),
  };
}

/** Las filas de la base como las leen el validador y los mapas de calor. */
export function toSchedule(
  rotations: ReadonlyArray<{ id: string; day: number; number: number }>,
  matchups: ReadonlyArray<ScheduleMatchup & { rotationId: string }>,
  teams: ReadonlyArray<{ id: string; number: number; status: string }>,
  bases: ReadonlyArray<{ id: string; day: number }>,
) {
  return {
    schedule: rotations.map(
      ({ id, day, number }): ScheduleRotation => ({
        id,
        day: day as Day,
        number,
        matchups: matchups.filter((matchup) => matchup.rotationId === id),
      }),
    ),
    teams: teams.map(({ id, number, status }) => ({ id, number, active: status === "ACTIVE" })),
    bases: bases.map((base) => ({ id: base.id, day: base.day as Day })),
  };
}

/** Cuántas veces se cruzó cada par de equipos (para el mapa de calor equipo × equipo). */
export function pairCounts(rotations: readonly ScheduleRotation[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const rotation of rotations) {
    for (const matchup of rotation.matchups) {
      if (matchup.teamAId === matchup.teamBId) continue;
      const key = pairCountKey(matchup.teamAId, matchup.teamBId);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

/** La rotación que sigue (ADR-118): la primera pendiente de la jornada en curso, que es la más alta
 *  con una rotación iniciada, o de una posterior. Una pendiente de una jornada anterior se inicia a
 *  mano. */
export function nextPendingRotation<
  T extends { day: number; number: number; status: "PENDING" | "ACTIVE" | "CLOSED" },
>(rotations: readonly T[]): T | null {
  const currentDay = Math.max(
    0,
    ...rotations
      .filter((rotation) => rotation.status !== "PENDING")
      .map((rotation) => rotation.day),
  );
  const [next] = rotations
    .filter((rotation) => rotation.status === "PENDING" && rotation.day >= currentDay)
    .sort((a, b) => a.day - b.day || a.number - b.number);
  return next ?? null;
}
