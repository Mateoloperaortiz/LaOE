import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import {
  balanceFor,
  findCheckIn,
  getOccasionsByIds,
  listAthleticMatches,
} from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";
import { DAY_MS } from "@/shared/lib/dates-pure";
import { groupBy } from "@/shared/lib/group-by";
import {
  predictionMarket,
  predictionOption,
  predictionPick,
  predictionSettings,
  predictionTicket,
} from "../schema";

type MarketRow = typeof predictionMarket.$inferSelect;
type TicketRow = typeof predictionTicket.$inferSelect;
type Match = Awaited<ReturnType<typeof listAthleticMatches>>[number];

export const SETTINGS_ID = "ATHLETIC";

/** Pronostica y cobra quien registró su asistencia al partido y no se la rechazaron. */
export async function hasCheckedIn(
  occasionId: string,
  personId: string,
  exec: Executor = getDb(),
): Promise<boolean> {
  const checkIn = await findCheckIn(occasionId, personId, exec);
  return checkIn?.status === "PENDING" || checkIn?.status === "APPROVED";
}

export async function getMatchCap(exec: Executor = getDb()): Promise<number | null> {
  const [row] = await exec
    .select({ matchCap: predictionSettings.matchCap })
    .from(predictionSettings)
    .where(eq(predictionSettings.id, SETTINGS_ID));
  return row?.matchCap ?? null;
}

interface MarketView {
  id: string;
  title: string;
  status: MarketRow["status"];
  winningOptionId: string | null;
  options: Array<{ id: string; label: string; pool: number }>;
  /** Lo apostado en pronósticos sencillos de este pronóstico. */
  pool: number;
}

interface MatchView {
  id: string;
  title: string;
  startsAt: Date;
  /** Se canceló y todavía no se devuelve lo apostado. */
  cancelled: boolean;
  markets: MarketView[];
  /** Lo apostado en parleys de este partido. */
  parlayPool: number;
}

function totalStake(rows: readonly { stake: number }[]): number {
  return rows.reduce((sum, row) => sum + row.stake, 0);
}

async function marketsFor(occasionIds: string[]): Promise<Map<string, MarketView[]>> {
  if (occasionIds.length === 0) return new Map();
  const db = getDb();
  const markets = await db
    .select()
    .from(predictionMarket)
    .where(inArray(predictionMarket.occasionId, occasionIds))
    .orderBy(asc(predictionMarket.createdAt));
  if (markets.length === 0) return new Map();
  const ids = markets.map((market) => market.id);
  const [options, picks] = await Promise.all([
    db
      .select()
      .from(predictionOption)
      .where(inArray(predictionOption.marketId, ids))
      .orderBy(asc(predictionOption.sortOrder)),
    db
      .select({
        ticketId: predictionPick.ticketId,
        marketId: predictionPick.marketId,
        optionId: predictionPick.optionId,
        stake: predictionTicket.stake,
      })
      .from(predictionPick)
      .innerJoin(predictionTicket, eq(predictionTicket.id, predictionPick.ticketId))
      .where(inArray(predictionPick.marketId, ids)),
  ]);
  const legsByTicket = new Map<string, number>();
  for (const pick of picks)
    legsByTicket.set(pick.ticketId, (legsByTicket.get(pick.ticketId) ?? 0) + 1);
  const singles = picks.filter((pick) => legsByTicket.get(pick.ticketId) === 1);
  return groupBy(
    markets,
    (market) => market.occasionId,
    (market) => ({
      id: market.id,
      title: market.title,
      status: market.status,
      winningOptionId: market.winningOptionId,
      options: options
        .filter((option) => option.marketId === market.id)
        .map(({ id, label }) => ({
          id,
          label,
          pool: totalStake(singles.filter((pick) => pick.optionId === id)),
        })),
      pool: totalStake(singles.filter((pick) => pick.marketId === market.id)),
    }),
  );
}

async function parlayPools(occasionIds: string[]): Promise<Map<string, number>> {
  if (occasionIds.length === 0) return new Map();
  const rows = await getDb()
    .select({
      occasionId: predictionTicket.occasionId,
      stake: predictionTicket.stake,
      legs: sql<number>`(select count(*) from prediction_pick p where p.ticket_id = ${predictionTicket.id})::int`,
    })
    .from(predictionTicket)
    .where(inArray(predictionTicket.occasionId, occasionIds));
  const pools = new Map<string, number>();
  for (const row of rows) {
    if (row.legs > 1) pools.set(row.occasionId, (pools.get(row.occasionId) ?? 0) + row.stake);
  }
  return pools;
}

/** Los partidos del último mes a los próximos dos meses, sin los cancelados. */
function matchesAround(now: Date): Promise<Match[]> {
  return listAthleticMatches(
    new Date(now.getTime() - 30 * DAY_MS),
    new Date(now.getTime() + 60 * DAY_MS),
  );
}

/**
 * Los de la Operación: esos y, de cualquier fecha, los que tienen algo en juego. Detienen el cierre de
 * puntos, y si no salieran aquí nadie podría resolverlos.
 */
export async function listPredictionMatches(now = new Date()): Promise<MatchView[]> {
  const [around, inPlay] = await Promise.all([
    matchesAround(now),
    getDb()
      .selectDistinct({ id: predictionTicket.occasionId })
      .from(predictionTicket)
      .where(eq(predictionTicket.status, "OPEN")),
  ]);
  const shown = new Set(around.map((match) => match.id));
  const others = await getOccasionsByIds(inPlay.flatMap(({ id }) => (shown.has(id) ? [] : [id])));
  const matches = [...others.values(), ...around];
  return withMarkets(matches.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()));
}

async function withMarkets(matches: readonly Match[]): Promise<MatchView[]> {
  const ids = matches.map((match) => match.id);
  const [markets, pools] = await Promise.all([marketsFor(ids), parlayPools(ids)]);
  return matches.map((match) => ({
    id: match.id,
    title: match.title,
    startsAt: match.startsAt,
    cancelled: match.status === "CANCELLED",
    markets: markets.get(match.id) ?? [],
    parlayPool: pools.get(match.id) ?? 0,
  }));
}

interface MyTicket {
  id: string;
  occasionId: string;
  stake: number;
  status: TicketRow["status"];
  payout: number | null;
  picks: Array<{ marketTitle: string; optionLabel: string }>;
}

/** Un partido con lo que le queda a la persona por apostar en él y solo los pronósticos abiertos. */
export type OpenMatch = MatchView & { remaining: number };

interface MyPredictions {
  balance: number;
  /** Los partidos con asistencia registrada y algo por pronosticar que todavía no empiezan. */
  matches: OpenMatch[];
  tickets: MyTicket[];
}

export async function myPredictions(personId: string, now = new Date()): Promise<MyPredictions> {
  const term = await getCurrentTerm();
  const [allMatches, cap, balance, tickets] = await Promise.all([
    matchesAround(now).then(withMarkets),
    getMatchCap(),
    term ? balanceFor(personId, term.id) : 0,
    getDb()
      .select()
      .from(predictionTicket)
      .where(eq(predictionTicket.personId, personId))
      .orderBy(desc(predictionTicket.createdAt))
      .limit(50),
  ]);
  const upcoming: OpenMatch[] = [];
  for (const match of allMatches) {
    const markets = match.markets.filter((market) => market.status === "OPEN");
    if (match.startsAt <= now || markets.length === 0) continue;
    if (!(await hasCheckedIn(match.id, personId))) continue;
    const spent = totalStake(
      tickets.filter((ticket) => ticket.occasionId === match.id && ticket.status !== "REFUNDED"),
    );
    upcoming.push({ ...match, markets, remaining: Math.max((cap ?? 0) - spent, 0) });
  }
  const picks =
    tickets.length === 0
      ? []
      : await getDb()
          .select({
            ticketId: predictionPick.ticketId,
            marketTitle: predictionMarket.title,
            optionLabel: predictionOption.label,
          })
          .from(predictionPick)
          .innerJoin(predictionMarket, eq(predictionMarket.id, predictionPick.marketId))
          .innerJoin(predictionOption, eq(predictionOption.id, predictionPick.optionId))
          .where(
            inArray(
              predictionPick.ticketId,
              tickets.map((ticket) => ticket.id),
            ),
          );
  return {
    balance,
    matches: upcoming,
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      occasionId: ticket.occasionId,
      stake: ticket.stake,
      status: ticket.status,
      payout: ticket.payout,
      picks: picks
        .filter((pick) => pick.ticketId === ticket.id)
        .map((pick) => ({ marketTitle: pick.marketTitle, optionLabel: pick.optionLabel })),
    })),
  };
}
