import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import {
  competitionBase,
  competitionMatchup,
  competitionResult,
  competitionRotation,
  competitionStaff,
  competitionTeam,
} from "../schema";
import { baseCrew } from "./crew-reads";
import type { PowerDetail } from "./powers-pure";
import { type JudgeMatchupPowers, judgePowers } from "./powers-reads";
import { type PublicTeam, publicTeamLookup } from "./public-team-pure";
import { listBases, listTeams } from "./reads";
import { type RouteStop, toRouteStops } from "./route-pure";
import { nextPendingRotation, toSchedule } from "./schedule-pure";
import type { BaseKind, Outcome } from "./scoring-pure";
import { listJudgeDebts } from "./tracking";
import { judgeNudges } from "./tracking-pure";

// --- Rotaciones y enfrentamientos ----------------------------------------------------------------

type RotationRow = typeof competitionRotation.$inferSelect;

export interface MatchupView {
  id: string;
  rotationId: string;
  base: { id: string; name: string; kind: BaseKind; location: string | null; orderIndex: number };
  teamA: PublicTeam & { id: string };
  teamB: PublicTeam & { id: string };
  /** El resultado de la cancha. */
  outcome: Outcome | null;
  /** El resultado oficial: con poderes puede diferir del de la cancha (ADR-098). */
  official: Outcome | null;
  /** Con poderes, el desglose del resultado vigente. */
  powerDetail: PowerDetail | null;
  /** Cuándo se cerraron los poderes (ADR-106). */
  startedAt: Date | null;
  notes: string;
}

export interface RotationView extends RotationRow {
  matchups: MatchupView[];
}

/** Los equipos de unos enfrentamientos, por id. */
async function teamsOf(matchups: ReadonlyArray<{ teamAId: string; teamBId: string }>) {
  const ids = [...new Set(matchups.flatMap(({ teamAId, teamBId }) => [teamAId, teamBId]))];
  const teams = ids.length
    ? await getDb().select().from(competitionTeam).where(inArray(competitionTeam.id, ids))
    : [];
  const teamOf = publicTeamLookup(teams);
  return (id: string) => ({ id, ...teamOf(id) });
}

/** El resultado vigente de cada enfrentamiento que lo tiene. */
async function currentResults(matchupIds: string[]) {
  const results = matchupIds.length
    ? await getDb()
        .select()
        .from(competitionResult)
        .where(
          and(
            inArray(competitionResult.matchupId, matchupIds),
            isNull(competitionResult.supersededAt),
          ),
        )
    : [];
  return new Map(results.map((result) => [result.matchupId, result]));
}

async function matchupsOf(rotationIds: string[]): Promise<MatchupView[]> {
  if (rotationIds.length === 0) return [];
  const rows = await getDb()
    .select({ matchup: competitionMatchup, base: competitionBase })
    .from(competitionMatchup)
    .innerJoin(competitionBase, eq(competitionBase.id, competitionMatchup.baseId))
    .where(inArray(competitionMatchup.rotationId, rotationIds))
    .orderBy(asc(competitionBase.orderIndex));
  const teamOf = await teamsOf(rows.map((row) => row.matchup));
  const resultByMatchup = await currentResults(rows.map((row) => row.matchup.id));
  return rows.map(({ matchup, base }) => {
    const result = resultByMatchup.get(matchup.id);
    return {
      id: matchup.id,
      rotationId: matchup.rotationId,
      base: {
        id: base.id,
        name: base.name,
        kind: base.kind,
        location: base.location,
        orderIndex: base.orderIndex,
      },
      teamA: teamOf(matchup.teamAId),
      teamB: teamOf(matchup.teamBId),
      outcome: result?.outcome ?? null,
      official: result ? (result.officialOutcome ?? result.outcome) : null,
      powerDetail: result?.powerDetail ?? null,
      startedAt: matchup.startedAt,
      notes: result?.notes ?? "",
    };
  });
}

/** Las paradas de un equipo en las dos jornadas (ADR-097): solo sus enfrentamientos, con el rival y
 *  el resultado vigente. */
export async function listRouteStops(competitionId: string, teamId: string): Promise<RouteStop[]> {
  const rows = await getDb()
    .select({
      matchup: competitionMatchup,
      base: competitionBase,
      rotation: {
        id: competitionRotation.id,
        day: competitionRotation.day,
        number: competitionRotation.number,
        status: competitionRotation.status,
      },
    })
    .from(competitionMatchup)
    .innerJoin(competitionRotation, eq(competitionRotation.id, competitionMatchup.rotationId))
    .innerJoin(competitionBase, eq(competitionBase.id, competitionMatchup.baseId))
    .where(
      and(
        eq(competitionRotation.competitionId, competitionId),
        or(eq(competitionMatchup.teamAId, teamId), eq(competitionMatchup.teamBId, teamId)),
      ),
    );
  if (rows.length === 0) return [];
  const teamOf = await teamsOf(rows.map((row) => row.matchup));
  const resultByMatchup = await currentResults(rows.map((row) => row.matchup.id));
  return toRouteStops({
    teamId,
    rotations: rows.map((row) => row.rotation),
    matchups: rows.map(({ matchup, base }) => {
      const result = resultByMatchup.get(matchup.id);
      const totals = result?.powerDetail?.teams;
      return {
        rotationId: matchup.rotationId,
        base: { name: base.name, kind: base.kind, location: base.location },
        teamA: teamOf(matchup.teamAId),
        teamB: teamOf(matchup.teamBId),
        outcome: result?.outcome ?? null,
        official: result?.officialOutcome ?? null,
        points: totals ? { a: totals.A.total, b: totals.B.total } : null,
      };
    }),
  });
}

export interface RotationSummary extends RotationRow {
  matchupCount: number;
  resultCount: number;
}

export async function listRotations(competitionId: string): Promise<RotationSummary[]> {
  const db = getDb();
  const rotations = await db
    .select()
    .from(competitionRotation)
    .where(eq(competitionRotation.competitionId, competitionId))
    .orderBy(asc(competitionRotation.day), asc(competitionRotation.number));
  if (rotations.length === 0) return [];
  const counts = await db
    .select({
      rotationId: competitionMatchup.rotationId,
      matchups: sql<number>`count(*)::int`,
      results: sql<number>`count(${competitionResult.id})::int`,
    })
    .from(competitionMatchup)
    .leftJoin(
      competitionResult,
      and(
        eq(competitionResult.matchupId, competitionMatchup.id),
        isNull(competitionResult.supersededAt),
      ),
    )
    .where(
      inArray(
        competitionMatchup.rotationId,
        rotations.map((rotation) => rotation.id),
      ),
    )
    .groupBy(competitionMatchup.rotationId);
  const byRotation = new Map(counts.map((row) => [row.rotationId, row]));
  return rotations.map((rotation) => ({
    ...rotation,
    matchupCount: byRotation.get(rotation.id)?.matchups ?? 0,
    resultCount: byRotation.get(rotation.id)?.results ?? 0,
  }));
}

export async function getRotation(
  competitionId: string,
  rotationId: string,
): Promise<RotationView | null> {
  const [rotation] = await getDb()
    .select()
    .from(competitionRotation)
    .where(
      and(
        eq(competitionRotation.id, rotationId),
        eq(competitionRotation.competitionId, competitionId),
      ),
    )
    .limit(1);
  if (!rotation) return null;
  return { ...rotation, matchups: await matchupsOf([rotation.id]) };
}

/** La rotación en curso y la que sigue (ADR-118), con sus enfrentamientos. */
export async function getLiveRotations(
  competitionId: string,
): Promise<{ current: RotationView | null; next: RotationView | null }> {
  const rotations = await getDb()
    .select()
    .from(competitionRotation)
    .where(eq(competitionRotation.competitionId, competitionId));
  const current = rotations.find((rotation) => rotation.status === "ACTIVE");
  const next = nextPendingRotation(rotations);
  const ids = [current?.id, next?.id].filter((id): id is string => Boolean(id));
  const matchups = await matchupsOf(ids);
  const view = (rotation: RotationRow | null | undefined) =>
    rotation
      ? { ...rotation, matchups: matchups.filter((item) => item.rotationId === rotation.id) }
      : null;
  return { current: view(current), next: view(next) };
}

/** Enfrentamientos de rotaciones ya cerradas que siguen sin resultado. */
export async function listPendingMatchups(competitionId: string): Promise<MatchupView[]> {
  const closed = await getDb()
    .select({ id: competitionRotation.id })
    .from(competitionRotation)
    .where(
      and(
        eq(competitionRotation.competitionId, competitionId),
        eq(competitionRotation.status, "CLOSED"),
      ),
    );
  const matchups = await matchupsOf(closed.map((rotation) => rotation.id));
  return matchups.filter((matchup) => matchup.outcome === null);
}

/** Las rotaciones de una competencia con sus enfrentamientos, para el validador y los mapas de calor. */
export async function scheduleRows(competitionId: string, exec: Executor = getDb()) {
  const rotations = await exec
    .select()
    .from(competitionRotation)
    .where(eq(competitionRotation.competitionId, competitionId));
  const matchups = rotations.length
    ? await exec
        .select()
        .from(competitionMatchup)
        .where(
          inArray(
            competitionMatchup.rotationId,
            rotations.map((rotation) => rotation.id),
          ),
        )
    : [];
  return { rotations, matchups };
}

/** El calendario completo como lo leen el validador y los mapas de calor. */
export async function getScheduleForValidation(competitionId: string) {
  const { rotations, matchups } = await scheduleRows(competitionId);
  const teams = await listTeams(competitionId);
  const bases = await listBases(competitionId);
  const { schedule, ...rest } = toSchedule(rotations, matchups, teams, bases);
  return { rotations: schedule, ...rest };
}

// --- Juez ----------------------------------------------------------------------------------------

/** Lo que ve un juez de sus bases en la rotación en curso: los enfrentamientos con sus poderes, el
 *  aviso cuando le falta registrar y las rotaciones cerradas sin su resultado (ADR-105). */
export async function judgeView(competitionId: string, personId: string) {
  const db = getDb();
  const own = await db
    .select({ baseId: competitionStaff.baseId })
    .from(competitionStaff)
    .where(
      and(
        eq(competitionStaff.competitionId, competitionId),
        eq(competitionStaff.personId, personId),
      ),
    );
  const baseIds = own.flatMap((row) => (row.baseId ? [row.baseId] : []));
  const bases = baseIds.length
    ? await db.select().from(competitionBase).where(inArray(competitionBase.id, baseIds))
    : [];
  const crew = await baseCrew(baseIds);
  const { current, next } = await getLiveRotations(competitionId);
  const mine = (rotation: RotationView | null) =>
    rotation ? rotation.matchups.filter((matchup) => baseIds.includes(matchup.base.id)) : [];
  const currentMatchups = mine(current);
  const powers: Map<string, JudgeMatchupPowers> = current
    ? await judgePowers(
        current,
        currentMatchups.map((matchup) => ({
          id: matchup.id,
          baseKind: matchup.base.kind,
          teamAId: matchup.teamA.id,
          teamBId: matchup.teamB.id,
        })),
      )
    : new Map();
  const nudges = current
    ? judgeNudges(
        current.matchups.map((matchup) => ({
          id: matchup.id,
          baseId: matchup.base.id,
          recorded: matchup.outcome !== null,
        })),
        baseIds,
      )
    : [];
  const debts = await listJudgeDebts(baseIds);
  return {
    bases,
    current,
    next,
    currentMatchups,
    nextMatchups: mine(next),
    powers,
    crew,
    nudges,
    debts,
  };
}
