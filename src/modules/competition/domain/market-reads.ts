import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  competitionBet,
  competitionCreditEntry,
  competitionMarket,
  competitionMarketOption,
} from "../schema";
import { marketState, poolByOption } from "./betting-pure";

// --- Apuestas ------------------------------------------------------------------------------------

export interface MarketView {
  id: string;
  title: string;
  status: (typeof competitionMarket.$inferSelect)["status"];
  closesAt: Date | null;
  matchupId: string | null;
  winnerTeamId: string | null;
  options: string[];
  pools: Map<string, number>;
  bets: Array<{ id: string; teamId: string; pickTeamId: string; stake: number; createdAt: Date }>;
}

export async function listMarkets(competitionId: string, now = new Date()): Promise<MarketView[]> {
  const db = getDb();
  const markets = await db
    .select()
    .from(competitionMarket)
    .where(eq(competitionMarket.competitionId, competitionId))
    .orderBy(desc(competitionMarket.createdAt));
  if (markets.length === 0) return [];
  const ids = markets.map((market) => market.id);
  const options = await db
    .select()
    .from(competitionMarketOption)
    .where(inArray(competitionMarketOption.marketId, ids));
  const bets = await db.select().from(competitionBet).where(inArray(competitionBet.marketId, ids));
  return markets.map((market) => {
    const own = bets.filter((bet) => bet.marketId === market.id);
    return {
      id: market.id,
      title: market.title,
      status: marketState(market, now),
      closesAt: market.closesAt,
      matchupId: market.matchupId,
      winnerTeamId: market.winnerTeamId,
      options: options.filter((option) => option.marketId === market.id).map((o) => o.teamId),
      pools: poolByOption(own),
      bets: own.map(({ id, teamId, pickTeamId, stake, createdAt }) => ({
        id,
        teamId,
        pickTeamId,
        stake,
        createdAt,
      })),
    };
  });
}

/** Lo que recibió cada apuesta de un equipo: el pago si acertó o la devolución (ADR-091). Para el hub
 *  de capitanes (ADR-096), que solo muestra las apuestas del propio equipo. */
export async function listTeamBetReturns(
  competitionId: string,
  teamId: string,
): Promise<Map<string, { kind: "PAYOUT" | "REFUND"; amount: number }>> {
  const rows = await getDb()
    .select({
      betId: competitionCreditEntry.betId,
      kind: competitionCreditEntry.kind,
      amount: competitionCreditEntry.amount,
    })
    .from(competitionCreditEntry)
    .where(
      and(
        eq(competitionCreditEntry.competitionId, competitionId),
        eq(competitionCreditEntry.teamId, teamId),
        inArray(competitionCreditEntry.kind, ["PAYOUT", "REFUND"]),
      ),
    );
  const returns = new Map<string, { kind: "PAYOUT" | "REFUND"; amount: number }>();
  for (const row of rows) {
    if (row.betId && (row.kind === "PAYOUT" || row.kind === "REFUND")) {
      returns.set(row.betId, { kind: row.kind, amount: row.amount });
    }
  }
  return returns;
}

export async function creditBalances(competitionId: string): Promise<Map<string, number>> {
  const rows = await getDb()
    .select({
      teamId: competitionCreditEntry.teamId,
      total: sql<number>`sum(${competitionCreditEntry.amount})::int`,
    })
    .from(competitionCreditEntry)
    .where(eq(competitionCreditEntry.competitionId, competitionId))
    .groupBy(competitionCreditEntry.teamId);
  return new Map(rows.map((row) => [row.teamId, row.total]));
}
