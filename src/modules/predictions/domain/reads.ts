import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Executor } from "@/db/tx";
import { balanceFor, findCheckIn, listAthleticMatches } from "@/modules/participation";
import { getCurrentTerm } from "@/modules/terms";
import {
  predictionMarket,
  predictionOption,
  predictionPick,
  predictionSettings,
  predictionTicket,
} from "../schema";

type MarketRow = typeof predictionMarket.$inferSelect;
type TicketRow = typeof predictionTicket.$inferSelect;

export const SETTINGS_ID = "ATHLETIC";
const DAY_MS = 86_400_000;

/** Pronostica y cobra quien registró su asistencia al partido y no se la rechazaron. */
export async function isRegistered(occasionId: string, personId: string): Promise<boolean> {
  const checkIn = await findCheckIn(occasionId, personId);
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
  markets: MarketView[];
  /** Lo apostado en parleys de este partido. */
  parlayPool: number;
}

async function marketsFor(occasionIds: string[]): Promise<Map<string, MarketView[]>> {
  const result = new Map<string, MarketView[]>();
  if (occasionIds.length === 0) return result;
  const db = getDb();
  const markets = await db
    .select()
    .from(predictionMarket)
    .where(inArray(predictionMarket.occasionId, occasionIds))
    .orderBy(asc(predictionMarket.createdAt));
  const ids = markets.map((market) => market.id);
  const [options, picks] =
    ids.length === 0
      ? [[], []]
      : await Promise.all([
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
  const legs = new Map<string, number>();
  for (const pick of picks) legs.set(pick.ticketId, (legs.get(pick.ticketId) ?? 0) + 1);
  const singles = picks.filter((pick) => legs.get(pick.ticketId) === 1);
  for (const market of markets) {
    const own = options.filter((option) => option.marketId === market.id);
    const view: MarketView = {
      id: market.id,
      title: market.title,
      status: market.status,
      winningOptionId: market.winningOptionId,
      options: own.map((option) => ({
        id: option.id,
        label: option.label,
        pool: singles
          .filter((pick) => pick.optionId === option.id)
          .reduce((sum, pick) => sum + pick.stake, 0),
      })),
      pool: singles
        .filter((pick) => pick.marketId === market.id)
        .reduce((sum, pick) => sum + pick.stake, 0),
    };
    result.set(market.occasionId, [...(result.get(market.occasionId) ?? []), view]);
  }
  return result;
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

/** Los partidos del último mes y de los próximos dos meses, con sus pronósticos y bolsas. */
export async function listPredictionMatches(now = new Date()): Promise<MatchView[]> {
  const matches = await listAthleticMatches(
    new Date(now.getTime() - 30 * DAY_MS),
    new Date(now.getTime() + 60 * DAY_MS),
  );
  const ids = matches.map((match) => match.id);
  const [markets, pools] = await Promise.all([marketsFor(ids), parlayPools(ids)]);
  return matches.map((match) => ({
    id: match.id,
    title: match.title,
    startsAt: match.startsAt,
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

interface MyPredictions {
  balance: number;
  cap: number | null;
  /** Los partidos con asistencia registrada que todavía no empiezan, con lo que ya apostó en cada uno. */
  matches: Array<MatchView & { spent: number }>;
  tickets: MyTicket[];
}

/** Lo que ve una persona en Mi OE: dónde puede pronosticar y lo que ya pronosticó. */
export async function myPredictions(personId: string, now = new Date()): Promise<MyPredictions> {
  const term = await getCurrentTerm();
  const [all, cap, balance, tickets] = await Promise.all([
    listPredictionMatches(now),
    getMatchCap(),
    term ? balanceFor(personId, term.id) : 0,
    getDb()
      .select()
      .from(predictionTicket)
      .where(eq(predictionTicket.personId, personId))
      .orderBy(desc(predictionTicket.createdAt))
      .limit(50),
  ]);
  const upcoming: Array<MatchView & { spent: number }> = [];
  for (const match of all) {
    if (match.startsAt <= now || !match.markets.some((market) => market.status === "OPEN"))
      continue;
    if (!(await isRegistered(match.id, personId))) continue;
    const spent = tickets
      .filter((ticket) => ticket.occasionId === match.id && ticket.status !== "REFUNDED")
      .reduce((sum, ticket) => sum + ticket.stake, 0);
    upcoming.push({ ...match, spent });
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
    cap,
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
