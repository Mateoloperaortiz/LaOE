import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getPeopleByIds } from "@/modules/people";
import {
  competitionBase,
  competitionMatchup,
  competitionResult,
  competitionRotation,
  competitionStaff,
  competitionSupport,
  competitionTeam,
} from "../schema";
import type { Day } from "./schedule-pure";
import type { BaseKind } from "./scoring-pure";
import {
  type BaseState,
  type DelayRow,
  delayRanking,
  rotationChecklist,
  type TrackingBase,
  type TrackingMatchup,
} from "./tracking-pure";

// Lecturas del seguimiento del registro de resultados (ADR-105). Solo leen: el panel de la operación
// ve qué bases ya registraron, qué se debe y quién se demora más, con el líder y el calificador de cada
// base solo por nombre; el líder ve qué rotación cerrada quedó sin su resultado.

export interface TrackerBase {
  id: string;
  name: string;
  day: Day;
  orderIndex: number;
  kind: BaseKind;
  judges: string[];
  graders: string[];
}

interface TrackerTeam {
  number: number;
  name: string;
}

export interface RecordingTracker {
  /** La jornada de la tabla de demoras. */
  day: Day;
  /** La rotación en curso, si hay, con su lista. */
  current: {
    rotation: { id: string; day: Day; number: number };
    recorded: number;
    total: number;
    rows: Array<{ matchupId: string; base: TrackerBase; state: BaseState }>;
  } | null;
  /** Los enfrentamientos de rotaciones cerradas sin resultado, de las dos jornadas. */
  debts: Array<{
    matchupId: string;
    rotation: { day: Day; number: number };
    base: TrackerBase;
    teamA: TrackerTeam;
    teamB: TrackerTeam;
  }>;
  /** Rotaciones de la jornada que ya empezaron. */
  playedRotations: number;
  ranking: Array<DelayRow & { base: TrackerBase }>;
}

/** Las filas de una competencia que lee el seguimiento. */
async function readTrackerRows(competitionId: string) {
  const db = getDb();
  const [rotationRows, bases, judges, graders, teams] = await Promise.all([
    db
      .select({
        id: competitionRotation.id,
        day: competitionRotation.day,
        number: competitionRotation.number,
        status: competitionRotation.status,
        startsAt: competitionRotation.startsAt,
      })
      .from(competitionRotation)
      .where(eq(competitionRotation.competitionId, competitionId))
      .orderBy(asc(competitionRotation.day), asc(competitionRotation.number)),
    db
      .select({
        id: competitionBase.id,
        name: competitionBase.name,
        day: competitionBase.day,
        orderIndex: competitionBase.orderIndex,
        kind: competitionBase.kind,
      })
      .from(competitionBase)
      .where(eq(competitionBase.competitionId, competitionId)),
    db
      .select({ baseId: competitionStaff.baseId, personId: competitionStaff.personId })
      .from(competitionStaff)
      .where(
        and(eq(competitionStaff.competitionId, competitionId), eq(competitionStaff.role, "JUDGE")),
      )
      .orderBy(asc(competitionStaff.createdAt)),
    db
      .select({ baseId: competitionSupport.baseId, personId: competitionSupport.personId })
      .from(competitionSupport)
      .where(
        and(
          eq(competitionSupport.competitionId, competitionId),
          eq(competitionSupport.role, "GRADER"),
        ),
      )
      .orderBy(asc(competitionSupport.createdAt)),
    db
      .select({
        id: competitionTeam.id,
        number: competitionTeam.number,
        name: competitionTeam.name,
      })
      .from(competitionTeam)
      .where(eq(competitionTeam.competitionId, competitionId)),
  ]);
  const rotations = rotationRows.map((row) => ({ ...row, day: row.day as Day }));
  const started = rotations.filter((rotation) => rotation.status !== "PENDING");
  const matchups = started.length
    ? await db
        .select({
          id: competitionMatchup.id,
          rotationId: competitionMatchup.rotationId,
          baseId: competitionMatchup.baseId,
          teamAId: competitionMatchup.teamAId,
          teamBId: competitionMatchup.teamBId,
          startedAt: competitionMatchup.startedAt,
        })
        .from(competitionMatchup)
        .where(
          inArray(
            competitionMatchup.rotationId,
            started.map((rotation) => rotation.id),
          ),
        )
    : [];
  // Todas las filas, también las reemplazadas: el primer registro cuenta aunque se haya corregido.
  const results = matchups.length
    ? await db
        .select({
          matchupId: competitionResult.matchupId,
          recordedById: competitionResult.recordedById,
          supersededAt: competitionResult.supersededAt,
          createdAt: competitionResult.createdAt,
        })
        .from(competitionResult)
        .where(
          inArray(
            competitionResult.matchupId,
            matchups.map((row) => row.id),
          ),
        )
        .orderBy(asc(competitionResult.createdAt), asc(competitionResult.id))
    : [];
  return { rotations, started, bases, judges, graders, teams, matchups, results };
}

type TrackerRows = Awaited<ReturnType<typeof readTrackerRows>>;

/** Un valor de cada persona asignada, por base y en el orden de las filas. */
function byBase(
  rows: ReadonlyArray<{ baseId: string | null; personId: string }>,
  value: (personId: string) => string,
): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const { baseId, personId } of rows) {
    if (baseId) grouped.set(baseId, [...(grouped.get(baseId) ?? []), value(personId)]);
  }
  return grouped;
}

async function trackerBases({
  bases,
  judges,
  graders,
}: TrackerRows): Promise<Map<string, TrackerBase>> {
  const people = await getPeopleByIds([
    ...new Set([...judges, ...graders].map((row) => row.personId)),
  ]);
  const nameOf = (personId: string) => people.get(personId)?.fullName ?? "";
  const judgeNames = byBase(judges, nameOf);
  const graderNames = byBase(graders, nameOf);
  return new Map(
    bases.map((row) => [
      row.id,
      {
        ...row,
        day: row.day as Day,
        judges: judgeNames.get(row.id) ?? [],
        graders: graderNames.get(row.id) ?? [],
      },
    ]),
  );
}

/** Cada enfrentamiento con su primer registro y si tiene un resultado vigente. */
function trackingMatchups({ matchups, results }: TrackerRows): TrackingMatchup[] {
  const first = new Map<string, TrackerRows["results"][number]>();
  const recorded = new Set<string>();
  for (const row of results) {
    if (!first.has(row.matchupId)) first.set(row.matchupId, row);
    if (row.supersededAt === null) recorded.add(row.matchupId);
  }
  return matchups.map(({ id, rotationId, baseId, startedAt }) => ({
    id,
    rotationId,
    baseId,
    startedAt,
    recorded: recorded.has(id),
    firstRecordedAt: first.get(id)?.createdAt ?? null,
    firstRecordedById: first.get(id)?.recordedById ?? null,
  }));
}

/** Los enfrentamientos de rotaciones cerradas sin resultado, por rotación y base. */
function listDebts(
  { rotations, teams, matchups }: TrackerRows,
  tracking: readonly TrackingMatchup[],
  baseOf: (id: string) => TrackerBase,
): RecordingTracker["debts"] {
  const recorded = new Set(tracking.filter((item) => item.recorded).map((item) => item.id));
  const rotationById = new Map(rotations.map((rotation) => [rotation.id, rotation]));
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const teamOf = (id: string): TrackerTeam => ({
    number: teamById.get(id)?.number ?? 0,
    name: teamById.get(id)?.name ?? "",
  });
  return matchups
    .flatMap((row) => {
      const rotation = rotationById.get(row.rotationId);
      if (rotation?.status !== "CLOSED" || recorded.has(row.id)) return [];
      return [
        {
          matchupId: row.id,
          rotation: { day: rotation.day, number: rotation.number },
          base: baseOf(row.baseId),
          teamA: teamOf(row.teamAId),
          teamB: teamOf(row.teamBId),
        },
      ];
    })
    .sort(
      (a, b) =>
        a.rotation.day - b.rotation.day ||
        a.rotation.number - b.rotation.number ||
        a.base.orderIndex - b.base.orderIndex,
    );
}

/** El seguimiento de una competencia. `requestedDay` elige la jornada de la tabla; sin ella, la de la
 *  rotación en curso o, si no hay, la de la última que empezó. */
export async function getRecordingTracker(
  competitionId: string,
  requestedDay: Day | null = null,
): Promise<RecordingTracker> {
  const rows = await readTrackerRows(competitionId);
  const { rotations, started } = rows;
  const bases = await trackerBases(rows);
  const matchups = trackingMatchups(rows);
  const judgeIds = byBase(rows.judges, (personId) => personId);
  const trackingBases = new Map<string, TrackingBase & { day: Day }>(
    [...bases].map(([id, { day, orderIndex }]) => [
      id,
      { id, day, orderIndex, judgeIds: judgeIds.get(id) ?? [] },
    ]),
  );
  const baseOf = (id: string): TrackerBase =>
    bases.get(id) ?? {
      id,
      name: "",
      day: 1,
      orderIndex: Number.MAX_SAFE_INTEGER,
      kind: "NORMAL",
      judges: [],
      graders: [],
    };

  const active = rotations.find((rotation) => rotation.status === "ACTIVE");
  const day: Day = requestedDay ?? active?.day ?? started.at(-1)?.day ?? 1;
  let current: RecordingTracker["current"] = null;
  if (active) {
    const checklist = rotationChecklist(active, matchups, trackingBases);
    current = {
      rotation: { id: active.id, day: active.day, number: active.number },
      recorded: checklist.recorded,
      total: checklist.total,
      rows: checklist.rows.map(({ matchupId, baseId, state }) => ({
        matchupId,
        base: baseOf(baseId),
        state,
      })),
    };
  }
  return {
    day,
    current,
    debts: listDebts(rows, matchups, baseOf),
    playedRotations: started.filter((rotation) => rotation.day === day).length,
    ranking: delayRanking(day, rotations, matchups, trackingBases).map((row) => ({
      ...row,
      base: baseOf(row.baseId),
    })),
  };
}

/** Las rotaciones cerradas que quedaron sin el resultado de unas bases, para el aviso del líder. */
export async function listJudgeDebts(
  baseIds: string[],
): Promise<Array<{ matchupId: string; day: Day; number: number; baseName: string }>> {
  if (baseIds.length === 0) return [];
  const rows = await getDb()
    .select({
      matchupId: competitionMatchup.id,
      day: competitionRotation.day,
      number: competitionRotation.number,
      baseName: competitionBase.name,
    })
    .from(competitionMatchup)
    .innerJoin(competitionRotation, eq(competitionRotation.id, competitionMatchup.rotationId))
    .innerJoin(competitionBase, eq(competitionBase.id, competitionMatchup.baseId))
    .leftJoin(
      competitionResult,
      and(
        eq(competitionResult.matchupId, competitionMatchup.id),
        isNull(competitionResult.supersededAt),
      ),
    )
    .where(
      and(
        inArray(competitionMatchup.baseId, baseIds),
        eq(competitionRotation.status, "CLOSED"),
        isNull(competitionResult.id),
      ),
    )
    .orderBy(asc(competitionRotation.day), asc(competitionRotation.number));
  return rows.map((row) => ({ ...row, day: row.day as Day }));
}
