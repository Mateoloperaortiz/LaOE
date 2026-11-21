import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import {
  canParticipate,
  getMembershipRef,
  getPeopleByIds,
  socialVisibleIds,
} from "@/modules/people";
import { addDays, atHourIn } from "@/shared/lib/dates-pure";
import { leagueStanding, pointEntry } from "../schema";
import { dayKeyFor, GAMIFICATION_TIMEZONE } from "./gamification-pure";
import {
  type LeagueRow,
  type LeagueTier,
  leagueTable,
  leagueWeekOf,
  nextTiers,
  promoted,
} from "./league-pure";
import { ghPointCondition } from "./ledger-classification";

// Las ligas semanales (ADR-178): la liga de cada persona vive en `league_standing` por semana; la
// tabla se arma con los GH Points ganados en la semana, del mismo libro de puntos. Entra quien tiene la
// actividad prendida (ADR-175) y puede participar.

export interface LeagueView {
  weekStart: string;
  tier: LeagueTier;
  promoted: boolean;
  myPoints: number;
  table: Array<{ personId: string; name: string; points: number; me: boolean }>;
}

/**
 * Lo que un movimiento positivo aporta a la liga. Una devolución de un pronóstico no es ganancia, y de
 * un premio de pronóstico cuenta solo lo ganado de más: el premio menos lo apostado en ese pronóstico,
 * que es su movimiento PREDICTION_STAKE del mismo libro, nunca menos de cero.
 */
const earnedPoints = sql<number>`case
  when ${pointEntry.kind} = 'PREDICTION_REFUND' then 0
  when ${pointEntry.kind} = 'PREDICTION_PAYOUT' then greatest(
    ${pointEntry.points} + coalesce((
      select sum(stake.points) from point_entry stake
      where stake.prediction_ticket_id = ${pointEntry.predictionTicketId}
        and stake.kind = 'PREDICTION_STAKE'
    ), 0),
    0
  )
  else ${pointEntry.points}
end`;

/** Los GH Points ganados en una semana por estas personas. */
async function weekPoints(
  personIds: string[],
  weekStart: string,
  exec: Executor = getDb(),
): Promise<Map<string, number>> {
  if (personIds.length === 0) return new Map();
  const from = atHourIn(GAMIFICATION_TIMEZONE, weekStart, 0);
  const to = atHourIn(GAMIFICATION_TIMEZONE, addDays(weekStart, 7), 0);
  const rows = await exec
    .select({
      personId: pointEntry.personId,
      points: sql<number>`coalesce(sum(${earnedPoints}), 0)::int`,
    })
    .from(pointEntry)
    .where(
      and(
        inArray(pointEntry.personId, personIds),
        gte(pointEntry.createdAt, from),
        lt(pointEntry.createdAt, to),
        ghPointCondition,
        sql`${pointEntry.points} > 0`,
      ),
    )
    .groupBy(pointEntry.personId);
  return new Map(rows.map((row) => [row.personId, row.points]));
}

async function standingTier(
  personId: string,
  weekStart: string,
  exec: Executor = getDb(),
): Promise<LeagueTier | null> {
  const [row] = await exec
    .select({ tier: leagueStanding.tier })
    .from(leagueStanding)
    .where(and(eq(leagueStanding.personId, personId), eq(leagueStanding.weekStart, weekStart)));
  return row?.tier ?? null;
}

/**
 * La liga de la persona esta semana. Si falta y estuvo la semana anterior, primero se cierra esa
 * semana: quien abre su liga el lunes antes del cierre programado sube o baja igual. Si no estuvo,
 * empieza en Bronce.
 */
async function ensureStanding(personId: string, weekStart: string): Promise<LeagueTier> {
  const current = await standingTier(personId, weekStart);
  if (current) return current;
  const previous = await standingTier(personId, addDays(weekStart, -7));
  if (previous) await closeWeek(weekStart);
  await getDb()
    .insert(leagueStanding)
    .values({ personId, weekStart, tier: previous ?? "BRONCE" })
    .onConflictDoNothing();
  // Lo que quedó escrito, sea de este llamado o de un cierre que llegó a la vez.
  return (await standingTier(personId, weekStart)) ?? previous ?? "BRONCE";
}

/**
 * La liga de la persona esta semana, o `null` si no entra: no puede participar o tiene la actividad
 * apagada. La tabla solo trae a quienes tienen la actividad prendida.
 */
export async function myLeague(personId: string, now = new Date()): Promise<LeagueView | null> {
  const [visible, membership] = await Promise.all([
    socialVisibleIds([personId]),
    getMembershipRef(personId),
  ]);
  if (!visible.has(personId) || !canParticipate(membership?.status)) return null;
  const weekStart = leagueWeekOf(dayKeyFor(now));
  const tier = await ensureStanding(personId, weekStart);
  const db = getDb();
  const [peers, previous] = await Promise.all([
    db
      .select({ personId: leagueStanding.personId })
      .from(leagueStanding)
      .where(and(eq(leagueStanding.weekStart, weekStart), eq(leagueStanding.tier, tier))),
    db
      .select({ tier: leagueStanding.tier })
      .from(leagueStanding)
      .where(
        and(
          eq(leagueStanding.personId, personId),
          eq(leagueStanding.weekStart, addDays(weekStart, -7)),
        ),
      ),
  ]);
  const shown = await socialVisibleIds(peers.map((row) => row.personId));
  const ids = peers.map((row) => row.personId).filter((id) => shown.has(id));
  const [points, people] = await Promise.all([weekPoints(ids, weekStart), getPeopleByIds(ids)]);
  const table = leagueTable(
    ids.map((id) => ({ personId: id, tier, points: points.get(id) ?? 0 })),
  ).map((row) => ({
    personId: row.personId,
    name: people.get(row.personId)?.fullName?.trim() ?? "",
    points: row.points,
    me: row.personId === personId,
  }));
  return {
    weekStart,
    tier,
    promoted: promoted(previous[0]?.tier ?? null, tier),
    myPoints: points.get(personId) ?? 0,
    table,
  };
}

/**
 * Cierra la semana anterior (ADR-178 regla 3): con los puntos de esa semana, decide la liga de cada
 * persona para la semana actual. Es idempotente: una liga ya puesta para esta semana no se toca.
 */
export async function closeLeagueWeek(now = new Date()): Promise<{ moved: number }> {
  return closeWeek(leagueWeekOf(dayKeyFor(now)));
}

/**
 * El cierre de la semana anterior a `weekStart`. Lo corren el programado del lunes y quien abre su liga
 * antes que él, de a uno por semana: el segundo encuentra puestas las ligas del primero y no escribe
 * nada, así que el resultado se aplica una sola vez, llegue quien llegue primero.
 */
async function closeWeek(weekStart: string): Promise<{ moved: number }> {
  const previousWeek = addDays(weekStart, -7);
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`league-close:${weekStart}`}))`);
    const rows = await tx
      .select({ personId: leagueStanding.personId, tier: leagueStanding.tier })
      .from(leagueStanding)
      .where(eq(leagueStanding.weekStart, previousWeek));
    if (rows.length === 0) return { moved: 0 };
    const visible = await socialVisibleIds(rows.map((row) => row.personId));
    const stillIn = rows.filter((row) => visible.has(row.personId));
    const points = await weekPoints(
      stillIn.map((row) => row.personId),
      previousWeek,
      tx,
    );
    const standings: LeagueRow[] = stillIn.map((row) => ({
      personId: row.personId,
      tier: row.tier,
      points: points.get(row.personId) ?? 0,
    }));
    const next = nextTiers(standings);
    if (next.size === 0) return { moved: 0 };
    const inserted = await tx
      .insert(leagueStanding)
      .values([...next].map(([personId, tier]) => ({ personId, weekStart, tier })))
      .onConflictDoNothing()
      .returning({ personId: leagueStanding.personId });
    return { moved: inserted.length };
  });
}

/** Al anonimizar a la persona se van sus ligas (ADR-175 regla 4). */
export async function deleteLeagueStandingsFor(personId: string): Promise<number> {
  const rows = await getDb()
    .delete(leagueStanding)
    .where(eq(leagueStanding.personId, personId))
    .returning({ id: leagueStanding.id });
  return rows.length;
}
