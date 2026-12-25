import { and, eq, gt, inArray, isNotNull, or, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { type ActiveMemberRef, listActiveMemberRefs } from "@/modules/people";
import { getTerm } from "@/modules/terms";
import { todayKey } from "@/shared/lib/dates";
import type {
  GamerCredit,
  GamerGame,
  GamerParticipation,
  GamerProfile,
  GamerRankingMetric,
  GamerStanding,
} from "../gamer-types";
import { GAMER_GAMES } from "../gamer-types";
import {
  colorRun,
  game2048Run,
  panalGame,
  pointEntry,
  sudokuRun,
  termStanding,
  wordleGame,
} from "../schema";
import { gamerStreak, rankGamer, uniqueGamerParticipations } from "./gamer-pure";
import { gamerSnapshotStats, standingGamer, storedGamerMetric } from "./gamer-snapshot";
import { getGamificationLaunch } from "./gamification-launch";
import { legacyGamerKind } from "./ledger-classification";

/**
 * Los créditos vivos de los juegos, con el día de la partida y no el del crédito. Los legados
 * identificables conservan su fecha en Colombia y una reversión los excluye.
 */
function creditRows(
  exec: Executor,
  filter: { termId?: string; personId?: string },
): Promise<Array<GamerCredit & { termId: string }>> {
  return exec
    .select({
      personId: pointEntry.personId,
      termId: pointEntry.termId,
      points: pointEntry.points,
      game: sql<GamerGame>`case when ${pointEntry.kind}::text = 'LEGACY' then ${legacyGamerKind(pointEntry.legacyType)} else ${pointEntry.kind}::text end`,
      day: sql<string>`coalesce(${wordleGame.day}, ${game2048Run.day}, ${sudokuRun.day}, ${panalGame.day}, ${colorRun.day}, (${pointEntry.createdAt} at time zone 'America/Bogota')::date)::text`,
    })
    .from(pointEntry)
    .leftJoin(wordleGame, eq(wordleGame.id, pointEntry.wordleGameId))
    .leftJoin(game2048Run, eq(game2048Run.id, pointEntry.game2048RunId))
    .leftJoin(sudokuRun, eq(sudokuRun.id, pointEntry.sudokuRunId))
    .leftJoin(panalGame, eq(panalGame.id, pointEntry.panalGameId))
    .leftJoin(colorRun, eq(colorRun.id, pointEntry.colorRunId))
    .where(
      and(
        filter.termId ? eq(pointEntry.termId, filter.termId) : undefined,
        filter.personId ? eq(pointEntry.personId, filter.personId) : undefined,
        gt(pointEntry.points, 0),
        or(
          inArray(pointEntry.kind, GAMER_GAMES),
          and(eq(pointEntry.kind, "LEGACY"), isNotNull(legacyGamerKind(pointEntry.legacyType))),
        ),
        sql`not exists (select 1 from point_entry reversal where reversal.reversal_of_id = ${pointEntry.id})`,
      ),
    );
}

function participationsOf(credits: readonly GamerCredit[]): GamerParticipation[] {
  return uniqueGamerParticipations(
    credits.map(({ personId, day, game }) => ({ personId, day, game })),
  );
}

export async function loadGamerParticipations(
  termId: string,
  exec: Executor = getDb(),
): Promise<GamerParticipation[]> {
  return participationsOf(await creditRows(exec, { termId }));
}

/** Historia propia, sin nombres ni puestos de otras personas, para Mis datos y Persona 360. */
export async function listGamerHistoryFor(
  personId: string,
): Promise<Array<{ termId: string; day: string; game: GamerGame }>> {
  const rows = await creditRows(getDb(), { personId });
  const unique = new Map<string, { termId: string; day: string; game: GamerGame }>();
  for (const { termId, day, game } of rows)
    unique.set(`${termId}:${day}:${game}`, { termId, day, game });
  return [...unique.values()].sort(
    (a, b) => a.day.localeCompare(b.day) || a.game.localeCompare(b.game),
  );
}

function rankMembers(
  members: readonly ActiveMemberRef[],
  credits: readonly GamerCredit[],
): GamerStanding[] {
  return rankGamer(
    members.map(({ personId, fullName, anonymized }) => ({
      personId,
      name: fullName.trim(),
      anonymized,
    })),
    credits,
  );
}

/** También se usa bajo la barrera exclusiva del cierre, con el mismo executor. */
export async function rankGamerFromMembers(
  exec: Executor,
  termId: string,
  members: readonly ActiveMemberRef[],
): Promise<GamerStanding[]> {
  return rankMembers(members, await creditRows(exec, { termId }));
}

interface GamerSeason {
  ranking: GamerStanding[];
  positions: Array<{
    personId: string;
    rank: number;
    points: number | null;
    participations?: number | undefined;
    activeDays?: number | undefined;
  }>;
  totalPlayers: number;
  rankingMetric: GamerRankingMetric | null;
}

/** La clasificación que guardó el cierre; sin ella, o de antes de esta competencia, va vacía. */
async function frozenSeason(termId: string): Promise<GamerSeason> {
  const empty = { ranking: [], positions: [], totalPlayers: 0, rankingMetric: null };
  const [frozen] = await getDb()
    .select({ topGamer: termStanding.topGamer, stats: termStanding.stats })
    .from(termStanding)
    .where(eq(termStanding.termId, termId));
  if (!frozen) return empty;
  const stats = gamerSnapshotStats.parse(frozen.stats);
  const rankingMetric = storedGamerMetric(stats);
  if (!rankingMetric) return empty;
  const ranking = z
    .array(standingGamer)
    .parse(frozen.topGamer)
    .map((row) => ({
      ...row,
      points: rankingMetric === "POINTS" ? row.points : null,
      anonymized: false,
    }));
  return {
    ranking,
    positions:
      stats.gamerPositions ??
      ranking.map(({ personId, rank, points }) => ({ personId, rank, points })),
    totalPlayers: stats.gamerPlayers ?? ranking.length,
    rankingMetric,
  };
}

const seasonForRender = cache(async (termId: string) => {
  const [members, credits, term, launch] = await Promise.all([
    listActiveMemberRefs(true),
    creditRows(getDb(), { termId }),
    getTerm(termId),
    getGamificationLaunch(),
  ]);
  const participations = participationsOf(credits);
  if (term?.pointsClosedAt) {
    return { ...(await frozenSeason(termId)), participations, credits, term, launch };
  }
  const ranking = rankMembers(members, credits);
  const live: GamerSeason = {
    ranking,
    positions: ranking,
    totalPlayers: ranking.length,
    rankingMetric: "POINTS",
  };
  return { ...live, participations, credits, term, launch };
});

/** Misma privacidad de GH Points: diez personas y el puesto propio por otra lectura. */
export async function getGamerLeaderboard(termId: string): Promise<GamerStanding[]> {
  return (await seasonForRender(termId)).ranking.slice(0, 10);
}

export async function getGamerProfile(personId: string, termId: string): Promise<GamerProfile> {
  const { positions, totalPlayers, participations, credits, rankingMetric, term, launch } =
    await seasonForRender(termId);
  const closedAt = term?.pointsClosedAt;
  const effectiveNow = closedAt ?? new Date();
  const today = todayKey(effectiveNow);
  const mine = participations.filter((row) => row.personId === personId);
  const position = positions.find((row) => row.personId === personId);
  const frozen = closedAt ? position : undefined;
  const points = closedAt
    ? (frozen?.points ?? null)
    : credits.filter((row) => row.personId === personId).reduce((sum, row) => sum + row.points, 0);
  return {
    launched: Boolean(
      term?.gamePointsSeparated && launch.launchedAt && new Date(launch.launchedAt) <= effectiveNow,
    ),
    points: rankingMetric === "POINTS" ? points : null,
    rankingMetric,
    participations: frozen?.participations ?? mine.length,
    activeDays: frozen?.activeDays ?? new Set(mine.map((row) => row.day)).size,
    rank: position?.rank ?? null,
    totalPlayers,
    todayGames: closedAt ? [] : mine.filter((row) => row.day === today).map((row) => row.game),
    ...gamerStreak(
      mine.map((row) => row.day),
      term?.startsOn ?? today,
      term?.endsOn ?? today,
      today,
    ),
  };
}
