import { and, asc, desc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  competitionBet,
  competitionCreditEntry,
  competitionExtra,
  competitionExtraCriterion,
  competitionExtraJuryScore,
  competitionExtraScore,
  competitionMarket,
  competitionMatchup,
  competitionPointEntry,
  competitionResult,
  competitionRotation,
  competitionTeam,
} from "../schema";
import { type JuryTeamResult, juryRanking } from "./jury-pure";
import { getCompetition, listTeams } from "./reads";
import { type RubricLevel, rubricLevel, rubricTotal, THE_CHALLENGE_RUBRIC } from "./rubric-pure";
import type { Day } from "./schedule-pure";
import type { Outcome } from "./scoring-pure";
import { computeStandings, type StandingRow } from "./standings-pure";

// --- Posiciones, extras y libro ------------------------------------------------------------------

export interface Standings {
  overall: StandingRow[];
  day1: StandingRow[];
  day2: StandingRow[];
}

export async function listStandings(competitionId: string): Promise<Standings> {
  const db = getDb();
  const teams = await listTeams(competitionId);
  // La general suma los puntos de apuestas mientras las apuestas estén prendidas (ADR-104).
  const betting = (await getCompetition(competitionId))?.bettingEnabled;
  const credits = betting ? await standingCredits(competitionId) : new Map<string, number>();
  const points = await db
    .select({
      teamId: competitionPointEntry.teamId,
      day: competitionPointEntry.day,
      points: sql<number>`sum(${competitionPointEntry.points})::int`,
    })
    .from(competitionPointEntry)
    .where(eq(competitionPointEntry.competitionId, competitionId))
    .groupBy(competitionPointEntry.teamId, competitionPointEntry.day);
  const results = await db
    .select({
      day: competitionRotation.day,
      teamAId: competitionMatchup.teamAId,
      teamBId: competitionMatchup.teamBId,
      // Ganados, empatados y perdidos cuentan con el resultado oficial.
      outcome: sql<Outcome>`coalesce(${competitionResult.officialOutcome}, ${competitionResult.outcome})`,
    })
    .from(competitionResult)
    .innerJoin(competitionMatchup, eq(competitionMatchup.id, competitionResult.matchupId))
    .innerJoin(competitionRotation, eq(competitionRotation.id, competitionMatchup.rotationId))
    .where(
      and(
        eq(competitionRotation.competitionId, competitionId),
        isNull(competitionResult.supersededAt),
      ),
    );
  const standingsTeams = teams.map((team) => ({
    id: team.id,
    number: team.number,
    name: team.name,
    color: team.color,
    active: team.status === "ACTIVE",
  }));
  const pointRows = points.map((row) => ({ ...row, day: row.day as Day }));
  const resultRows = results.map((row) => ({ ...row, day: row.day as Day }));
  return {
    overall: computeStandings(standingsTeams, pointRows, resultRows, "overall", credits),
    day1: computeStandings(standingsTeams, pointRows, resultRows, 1),
    day2: computeStandings(standingsTeams, pointRows, resultRows, 2),
  };
}

export interface ExtraRubricTeam {
  /** Una nota por criterio, en el orden de la rúbrica; `null` si falta. */
  scores: Array<number | null>;
  total: number | null;
  level: RubricLevel | null;
}

export interface ExtraView {
  id: string;
  name: string;
  day: Day;
  totals: Map<string, number>;
  /** Con rúbrica: sus criterios, la escala y las notas de cada equipo. */
  rubric: {
    scale: number;
    criteria: Array<{ id: string; name: string; weight: number }>;
    teams: Map<string, ExtraRubricTeam>;
  } | null;
  /** De puntos directos: las notas de los jurados y el orden que dan (ADR-103), o `null` sin notas. */
  jury: {
    judges: Array<{ name: string; teams: number }>;
    ranking: JuryTeamResult[];
  } | null;
}

/** Las notas de la rúbrica de un extra, por equipo calificado. */
function rubricView(
  scale: number,
  criteria: ReadonlyArray<typeof competitionExtraCriterion.$inferSelect>,
  allScores: ReadonlyArray<typeof competitionExtraScore.$inferSelect>,
): NonNullable<ExtraView["rubric"]> {
  const ids = new Set(criteria.map((criterion) => criterion.id));
  const scores = allScores.filter((score) => ids.has(score.criterionId));
  const teamIds = [...new Set(scores.map((score) => score.teamId))];
  return {
    scale,
    criteria: criteria.map(({ id, name, weight }) => ({ id, name, weight })),
    teams: new Map(
      teamIds.map((teamId) => {
        const own = scores.filter((score) => score.teamId === teamId);
        const values = criteria.map(
          ({ id }) => own.find((score) => score.criterionId === id)?.score ?? null,
        );
        const total = rubricTotal(criteria, values);
        return [
          teamId,
          { scores: values, total, level: total === null ? null : rubricLevel(total) },
        ];
      }),
    ),
  };
}

/** Los jurados de un extra, sin importar mayúsculas en su nombre, y el orden que dan sus notas. */
function juryView(
  rows: ReadonlyArray<{ teamId: string; judge: string; scores: number[] }>,
  teamIds: readonly string[],
): NonNullable<ExtraView["jury"]> {
  const judges = new Map<string, { name: string; teams: number }>();
  for (const { judge } of rows) {
    const key = judge.toLowerCase();
    const entry = judges.get(key) ?? { name: judge, teams: 0 };
    entry.teams += 1;
    judges.set(key, entry);
  }
  return {
    judges: [...judges.values()].sort((a, b) => a.name.localeCompare(b.name, "es")),
    ranking: juryRanking(THE_CHALLENGE_RUBRIC.criteria, teamIds, rows),
  };
}

export async function listExtras(competitionId: string): Promise<ExtraView[]> {
  const db = getDb();
  const extras = await db
    .select()
    .from(competitionExtra)
    .where(eq(competitionExtra.competitionId, competitionId))
    .orderBy(asc(competitionExtra.day), asc(competitionExtra.createdAt));
  if (extras.length === 0) return [];
  const ids = extras.map((extra) => extra.id);
  const totals = await db
    .select({
      extraId: competitionPointEntry.extraId,
      teamId: competitionPointEntry.teamId,
      total: sql<number>`sum(${competitionPointEntry.points})::int`,
    })
    .from(competitionPointEntry)
    .where(inArray(competitionPointEntry.extraId, ids))
    .groupBy(competitionPointEntry.extraId, competitionPointEntry.teamId);
  const criteria = await db
    .select()
    .from(competitionExtraCriterion)
    .where(inArray(competitionExtraCriterion.extraId, ids))
    .orderBy(asc(competitionExtraCriterion.orderIndex));
  const jurySheets = await db
    .select({
      extraId: competitionExtraJuryScore.extraId,
      teamId: competitionExtraJuryScore.teamId,
      judge: competitionExtraJuryScore.judge,
      scores: competitionExtraJuryScore.scores,
    })
    .from(competitionExtraJuryScore)
    .where(inArray(competitionExtraJuryScore.extraId, ids))
    .orderBy(asc(competitionExtraJuryScore.createdAt));
  const activeTeamIds = jurySheets.length
    ? (
        await db
          .select({ id: competitionTeam.id })
          .from(competitionTeam)
          .where(
            and(
              eq(competitionTeam.competitionId, competitionId),
              eq(competitionTeam.status, "ACTIVE"),
            ),
          )
          .orderBy(asc(competitionTeam.number))
      ).map((team) => team.id)
    : [];
  const scores = criteria.length
    ? await db
        .select()
        .from(competitionExtraScore)
        .where(
          inArray(
            competitionExtraScore.criterionId,
            criteria.map((criterion) => criterion.id),
          ),
        )
    : [];
  return extras.map((extra) => {
    const { rubricScale } = extra;
    const juryRows = jurySheets.filter((row) => row.extraId === extra.id);
    return {
      id: extra.id,
      name: extra.name,
      day: extra.day as Day,
      totals: new Map(
        totals.filter((row) => row.extraId === extra.id).map((row) => [row.teamId, row.total]),
      ),
      rubric:
        rubricScale === null
          ? null
          : rubricView(
              rubricScale,
              criteria.filter((criterion) => criterion.extraId === extra.id),
              scores,
            ),
      jury: rubricScale === null && juryRows.length > 0 ? juryView(juryRows, activeTeamIds) : null,
    };
  });
}

export async function listLedger(competitionId: string, limit = 200) {
  return getDb()
    .select({
      id: competitionPointEntry.id,
      teamId: competitionPointEntry.teamId,
      teamNumber: competitionTeam.number,
      teamName: competitionTeam.name,
      day: competitionPointEntry.day,
      kind: competitionPointEntry.kind,
      points: competitionPointEntry.points,
      reason: competitionPointEntry.reason,
      createdAt: competitionPointEntry.createdAt,
    })
    .from(competitionPointEntry)
    .innerJoin(competitionTeam, eq(competitionTeam.id, competitionPointEntry.teamId))
    .where(eq(competitionPointEntry.competitionId, competitionId))
    .orderBy(desc(competitionPointEntry.createdAt))
    .limit(limit);
}

/** Lo que cada equipo suma a la general: el saldo, sin descontar lo apostado que sigue sin resolver. En
 *  una sola consulta, para no contar a medias una apuesta que entra durante la lectura. */
async function standingCredits(competitionId: string): Promise<Map<string, number>> {
  const rows = await getDb()
    .select({
      teamId: competitionCreditEntry.teamId,
      total: sql<number>`sum(${competitionCreditEntry.amount})::int`,
    })
    .from(competitionCreditEntry)
    .leftJoin(competitionBet, eq(competitionBet.id, competitionCreditEntry.betId))
    .leftJoin(competitionMarket, eq(competitionMarket.id, competitionBet.marketId))
    .where(
      and(
        eq(competitionCreditEntry.competitionId, competitionId),
        or(
          ne(competitionCreditEntry.kind, "STAKE"),
          isNull(competitionMarket.status),
          notInArray(competitionMarket.status, ["OPEN", "CLOSED"]),
        ),
      ),
    )
    .groupBy(competitionCreditEntry.teamId);
  return new Map(rows.map((row) => [row.teamId, row.total]));
}
