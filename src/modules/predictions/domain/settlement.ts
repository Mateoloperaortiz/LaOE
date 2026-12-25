import { and, eq, inArray, sql } from "drizzle-orm";
import type { CommandContext } from "@/db/tx";
import { type PredictionEntryKind, recordPredictionEntry } from "@/modules/participation";
import { tList } from "@/shared/copy";
import { predictionMarket, predictionPick, predictionTicket } from "../schema";
import { distributePool, parlayWon } from "./pools-pure";
import { hasCheckedIn } from "./reads";

// El reparto de las bolsas (ADR-197): cada pronóstico sencillo entra a la de su pronóstico y cada
// parley, a la de parleys de su partido. Quien llama ya tomó el candado del partido.

type MarketRow = typeof predictionMarket.$inferSelect;
type TicketRow = typeof predictionTicket.$inferSelect;

export function reasonFor(kind: PredictionEntryKind, matchTitle: string): string {
  const [stake, payout, refund] = tList("T-5152");
  const texts = {
    PREDICTION_STAKE: stake,
    PREDICTION_PAYOUT: payout,
    PREDICTION_REFUND: refund,
  };
  return texts[kind].replace("{partido}", matchTitle);
}

interface Settling {
  ticket: TicketRow;
  won: boolean;
}

/** Cierra un grupo de pronósticos: los que ya no asisten se devuelven; el resto, por bolsa. */
async function settle(
  ctx: CommandContext,
  group: Settling[],
  refunds: TicketRow[],
  matchTitle: string,
  now: Date,
): Promise<void> {
  const eligible: Settling[] = [];
  for (const item of group) {
    const { occasionId, personId } = item.ticket;
    if (await hasCheckedIn(occasionId, personId, ctx.tx)) eligible.push(item);
    else refunds.push(item.ticket);
  }
  const outcome = distributePool(eligible.map(({ ticket, won }) => ({ ...ticket, won })));
  if (outcome.kind === "REFUNDED") refunds.push(...eligible.map((item) => item.ticket));
  for (const ticket of refunds)
    await closeTicket(ctx, ticket, "REFUNDED", ticket.stake, matchTitle, now);
  if (outcome.kind === "PAID") {
    for (const item of eligible) {
      const payout = outcome.payouts.get(item.ticket.id) ?? 0;
      await closeTicket(ctx, item.ticket, payout > 0 ? "WON" : "LOST", payout, matchTitle, now);
    }
  }
}

async function closeTicket(
  ctx: CommandContext,
  ticket: TicketRow,
  status: "WON" | "LOST" | "REFUNDED",
  payout: number,
  matchTitle: string,
  now: Date,
): Promise<void> {
  await ctx.tx
    .update(predictionTicket)
    .set({ status, payout, settledAt: now })
    .where(and(eq(predictionTicket.id, ticket.id), eq(predictionTicket.status, "OPEN")));
  if (payout <= 0) return;
  const kind = status === "REFUNDED" ? "PREDICTION_REFUND" : "PREDICTION_PAYOUT";
  await recordPredictionEntry(ctx, {
    personId: ticket.personId,
    termId: ticket.termId,
    kind,
    points: payout,
    ticketId: ticket.id,
    reason: reasonFor(kind, matchTitle),
  });
}

/** Los pronósticos sencillos de un pronóstico ya resuelto o cancelado. */
export async function settleSingles(
  ctx: CommandContext,
  market: MarketRow,
  matchTitle: string,
  now: Date,
): Promise<void> {
  const rows = await ctx.tx
    .select({ ticket: predictionTicket, optionId: predictionPick.optionId })
    .from(predictionPick)
    .innerJoin(predictionTicket, eq(predictionTicket.id, predictionPick.ticketId))
    .where(and(eq(predictionPick.marketId, market.id), eq(predictionTicket.status, "OPEN")));
  const counts = await pickCounts(
    ctx,
    rows.map((row) => row.ticket.id),
  );
  const singles = rows.filter((row) => counts.get(row.ticket.id) === 1);
  if (market.status === "CANCELLED") {
    const refunds = singles.map((row) => row.ticket);
    return settle(ctx, [], refunds, matchTitle, now);
  }
  const group = singles.map((row) => ({
    ticket: row.ticket,
    won: row.optionId === market.winningOptionId,
  }));
  await settle(ctx, group, [], matchTitle, now);
}

async function pickCounts(ctx: CommandContext, ticketIds: string[]): Promise<Map<string, number>> {
  if (ticketIds.length === 0) return new Map();
  const rows = await ctx.tx
    .select({ ticketId: predictionPick.ticketId, n: sql<number>`count(*)::int` })
    .from(predictionPick)
    .where(inArray(predictionPick.ticketId, ticketIds))
    .groupBy(predictionPick.ticketId);
  return new Map(rows.map((row) => [row.ticketId, row.n]));
}

/**
 * La bolsa de parleys de un partido se reparte cuando ya se resolvió o se canceló cada pronóstico que
 * incluyen sus parleys abiertos. Un parley con un pronóstico cancelado se devuelve.
 */
export async function settleParlays(
  ctx: CommandContext,
  occasionId: string,
  matchTitle: string,
  now: Date,
): Promise<void> {
  const openTickets = await ctx.tx
    .select()
    .from(predictionTicket)
    .where(and(eq(predictionTicket.occasionId, occasionId), eq(predictionTicket.status, "OPEN")));
  const counts = await pickCounts(
    ctx,
    openTickets.map((ticket) => ticket.id),
  );
  const parlays = openTickets.filter((ticket) => (counts.get(ticket.id) ?? 0) > 1);
  if (parlays.length === 0) return;
  const picks = await ctx.tx
    .select({
      ticketId: predictionPick.ticketId,
      optionId: predictionPick.optionId,
      status: predictionMarket.status,
      winningOptionId: predictionMarket.winningOptionId,
    })
    .from(predictionPick)
    .innerJoin(predictionMarket, eq(predictionMarket.id, predictionPick.marketId))
    .where(
      inArray(
        predictionPick.ticketId,
        parlays.map((ticket) => ticket.id),
      ),
    );
  if (picks.some((pick) => pick.status === "OPEN" || pick.status === "DRAFT")) return;
  const refunds: TicketRow[] = [];
  const group: Settling[] = [];
  for (const ticket of parlays) {
    const ownPicks = picks.filter((pick) => pick.ticketId === ticket.id);
    if (ownPicks.some((pick) => pick.status === "CANCELLED")) refunds.push(ticket);
    else group.push({ ticket, won: parlayWon(ownPicks) });
  }
  await settle(ctx, group, refunds, matchTitle, now);
}
