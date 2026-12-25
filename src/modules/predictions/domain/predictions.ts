import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { shortAdvisoryLock } from "@/db/locks";
import { requireFound, requireRow, writtenRow } from "@/db/rows";
import { type Actor, type CommandContext, runCommand } from "@/db/tx";
import { balanceFor, getOccasion, recordPredictionEntry } from "@/modules/participation";
import { currentSeatAuthority } from "@/modules/people";
import { leadsWorkCommittee } from "@/modules/permanence";
import { getCurrentTerm } from "@/modules/terms";
import { t, tLabels, tList } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import {
  predictionMarket,
  predictionOption,
  predictionPick,
  predictionSettings,
  predictionTicket,
} from "../schema";
import { PREDICTION_MARKET_STATUSES, PREDICTION_TICKET_STATUSES } from "./predictions-pure";
import { getMatchCap, hasCheckedIn, SETTINGS_ID } from "./reads";
import { reasonFor, settleParlays, settleSingles } from "./settlement";

// Los pronósticos del Athletic (ADR-197): quien lidera el Athletic en el semestre los administra,
// quien decide por la VP de Gestión Humana fija el tope por persona y por partido, y pronostica quien
// registró su asistencia, hasta que el partido empieza.

const [
  notAthleticLeader,
  notAthleticMatch,
  notCapAuthority,
  matchStarted,
  tooFewOptions,
  wrongMarketStatus,
  capNotSet,
  matchNotStarted,
  foreignOption,
  notRegistered,
  onePickPerMarket,
  marketNotOpen,
  notEnoughPoints,
] = tList("T-5149");

type MarketRow = typeof predictionMarket.$inferSelect;
type TicketRow = typeof predictionTicket.$inferSelect;

async function assertAthleticLeader(ctx: CommandContext): Promise<void> {
  const term = await getCurrentTerm();
  const leads =
    ctx.actor.personId !== null &&
    term !== null &&
    (await leadsWorkCommittee(ctx.actor.personId, term.id, "ATHLETIC", ctx.tx));
  if (!leads) throw new DomainError(notAthleticLeader);
}

/** El partido del pronóstico: una ocasión del Athletic que no se canceló. */
async function athleticMatch(occasionId: string) {
  const match = await getOccasion(occasionId);
  if (!match || match.category !== "ATHLETIC_MATCH" || match.status === "CANCELLED") {
    throw new DomainError(notAthleticMatch);
  }
  return match;
}

// Todo en un mismo partido va de a uno: la bolsa de parleys se reparte cuando se resuelve el último
// pronóstico, y dos cierres a la vez no lo verían. Va antes que la fila del pronóstico, que el candado
// por persona y que el del semestre.
async function lockMatch(ctx: CommandContext, occasionId: string): Promise<void> {
  await shortAdvisoryLock(ctx.tx, `prediction-match:${occasionId}`);
}

/** Lee el pronóstico sin candado para saber de qué partido es, toma el partido y después la fila. */
async function lockMarketOfMatch(ctx: CommandContext, id: string): Promise<MarketRow> {
  const found = await requireRow(
    ctx.tx
      .select({ occasionId: predictionMarket.occasionId })
      .from(predictionMarket)
      .where(eq(predictionMarket.id, id)),
  );
  await lockMatch(ctx, found.occasionId);
  return requireRow(
    ctx.tx.select().from(predictionMarket).where(eq(predictionMarket.id, id)).for("update"),
  );
}

/** Gestión Humana fija cuántos GH Points puede apostar una persona en un partido. */
async function setMatchCap(ctx: CommandContext, rawCap: number): Promise<void> {
  const cap = z.number().int().min(1).max(1000).parse(rawCap);
  const decides =
    ctx.actor.personId !== null &&
    (await currentSeatAuthority(ctx.actor.personId, "VP_GH", ctx.tx)) !== null;
  if (!decides) throw new DomainError(notCapAuthority);
  const before = await getMatchCap(ctx.tx);
  await ctx.tx
    .insert(predictionSettings)
    .values({ id: SETTINGS_ID, matchCap: cap, updatedById: ctx.actor.personId })
    .onConflictDoUpdate({
      target: predictionSettings.id,
      set: { matchCap: cap, updatedById: ctx.actor.personId },
    });
  await ctx.audit({
    action: "prediction.cap-set",
    entityType: "prediction_settings",
    entityId: SETTINGS_ID,
    before: { matchCap: before },
    after: { matchCap: cap },
  });
}

const marketInputSchema = z.object({
  occasionId: z.string().trim().min(1),
  title: z.string().trim().min(2).max(160),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(12),
});

type MarketInput = z.input<typeof marketInputSchema>;

/** Nace en borrador; las opciones no se repiten. */
async function createMarket(
  ctx: CommandContext,
  raw: MarketInput,
  now = new Date(),
): Promise<{ id: string }> {
  const input = marketInputSchema.parse(raw);
  await assertAthleticLeader(ctx);
  await lockMatch(ctx, input.occasionId);
  const match = await athleticMatch(input.occasionId);
  if (match.startsAt <= now) throw new DomainError(matchStarted);
  const options = [...new Set(input.options)];
  if (options.length < 2) throw new DomainError(tooFewOptions, "options");
  const row = await writtenRow(
    ctx.tx
      .insert(predictionMarket)
      .values({ occasionId: input.occasionId, title: input.title, createdById: ctx.actor.personId })
      .returning({ id: predictionMarket.id }),
  );
  await ctx.tx
    .insert(predictionOption)
    .values(options.map((label, index) => ({ marketId: row.id, label, sortOrder: index })));
  await ctx.audit({
    action: "prediction.market-created",
    entityType: "prediction_market",
    entityId: row.id,
    after: { occasionId: input.occasionId, title: input.title, options },
  });
  return row;
}

/** Abrirlo exige el tope de Gestión Humana y que el partido no haya empezado. */
async function openMarket(ctx: CommandContext, id: string, now = new Date()): Promise<void> {
  await assertAthleticLeader(ctx);
  const market = await lockMarketOfMatch(ctx, id);
  if (market.status !== "DRAFT") throw new DomainError(wrongMarketStatus);
  if ((await getMatchCap(ctx.tx)) === null) throw new DomainError(capNotSet);
  const match = await athleticMatch(market.occasionId);
  if (match.startsAt <= now) throw new DomainError(matchStarted);
  await ctx.tx.update(predictionMarket).set({ status: "OPEN" }).where(eq(predictionMarket.id, id));
  await ctx.audit({
    action: "prediction.market-opened",
    entityType: "prediction_market",
    entityId: id,
    before: { status: "DRAFT" },
    after: { status: "OPEN" },
  });
}

/** El resultado se registra cuando el partido ya empezó, y reparte la bolsa. */
export async function resolveMarket(
  ctx: CommandContext,
  id: string,
  optionId: string,
  now = new Date(),
): Promise<void> {
  await assertAthleticLeader(ctx);
  const market = await lockMarketOfMatch(ctx, id);
  if (market.status !== "OPEN") throw new DomainError(wrongMarketStatus);
  const match = await athleticMatch(market.occasionId);
  if (match.startsAt > now) throw new DomainError(matchNotStarted);
  await requireRow(
    ctx.tx
      .select({ id: predictionOption.id })
      .from(predictionOption)
      .where(and(eq(predictionOption.id, optionId), eq(predictionOption.marketId, id))),
    foreignOption,
    "optionId",
  );
  await ctx.tx
    .update(predictionMarket)
    .set({
      status: "RESOLVED",
      winningOptionId: optionId,
      resolvedById: ctx.actor.personId,
      resolvedAt: now,
    })
    .where(eq(predictionMarket.id, id));
  await ctx.audit({
    action: "prediction.market-resolved",
    entityType: "prediction_market",
    entityId: id,
    before: { status: "OPEN" },
    after: { status: "RESOLVED", winningOptionId: optionId },
  });
  await settleSingles(
    ctx,
    { ...market, status: "RESOLVED", winningOptionId: optionId },
    match.title,
    now,
  );
  await settleParlays(ctx, market.occasionId, match.title, now);
}

/** Cancelarlo devuelve lo apostado en él, y los parleys que lo incluyen. */
export async function cancelMarket(
  ctx: CommandContext,
  id: string,
  now = new Date(),
): Promise<void> {
  await assertAthleticLeader(ctx);
  const market = await lockMarketOfMatch(ctx, id);
  if (market.status !== "DRAFT" && market.status !== "OPEN")
    throw new DomainError(wrongMarketStatus);
  await cancelAndRefund(ctx, market.occasionId, [market], now);
}

/**
 * Anula los pronósticos sin resolver del partido cancelado y devuelve lo apostado (ADR-197, precisión de
 * la regla 7). Repetirlo no devuelve dos veces: ya no hay apuestas abiertas.
 */
export async function cancelMatchPredictions(
  ctx: CommandContext,
  occasionId: string,
  now = new Date(),
): Promise<number> {
  await lockMatch(ctx, occasionId);
  const markets = await ctx.tx
    .select()
    .from(predictionMarket)
    .where(
      and(
        eq(predictionMarket.occasionId, occasionId),
        inArray(predictionMarket.status, ["DRAFT", "OPEN"]),
      ),
    )
    .orderBy(asc(predictionMarket.id))
    .for("update");
  if (markets.length > 0) await cancelAndRefund(ctx, occasionId, markets, now);
  return markets.length;
}

/** Anula estos pronósticos (ya tomados, del mismo partido) y devuelve sus apuestas y sus parleys. */
async function cancelAndRefund(
  ctx: CommandContext,
  occasionId: string,
  markets: MarketRow[],
  now: Date,
): Promise<void> {
  for (const market of markets) {
    await ctx.tx
      .update(predictionMarket)
      .set({ status: "CANCELLED" })
      .where(eq(predictionMarket.id, market.id));
    await ctx.audit({
      action: "prediction.market-cancelled",
      entityType: "prediction_market",
      entityId: market.id,
      before: { status: market.status },
      after: { status: "CANCELLED" },
    });
  }
  const match = await getOccasion(occasionId);
  const title = match?.title ?? "";
  for (const market of markets) {
    await settleSingles(ctx, { ...market, status: "CANCELLED" }, title, now);
  }
  await settleParlays(ctx, occasionId, title, now);
}

const ticketInputSchema = z.object({
  occasionId: z.string().trim().min(1),
  stake: z.number().int().min(1),
  picks: z
    .array(z.object({ marketId: z.string().trim().min(1), optionId: z.string().trim().min(1) }))
    .min(1)
    .max(12),
});

type TicketInput = z.input<typeof ticketInputSchema>;
type Ticket = z.output<typeof ticketInputSchema>;

/** Cada elección es de un pronóstico abierto de ese partido, y ningún pronóstico se repite. */
async function assertPicks(
  ctx: CommandContext,
  input: Pick<Ticket, "occasionId" | "picks">,
): Promise<void> {
  const marketIds = input.picks.map((pick) => pick.marketId);
  if (new Set(marketIds).size !== marketIds.length) throw new DomainError(onePickPerMarket);
  const markets = await ctx.tx
    .select()
    .from(predictionMarket)
    .where(inArray(predictionMarket.id, marketIds));
  const options = await ctx.tx
    .select()
    .from(predictionOption)
    .where(
      inArray(
        predictionOption.id,
        input.picks.map((pick) => pick.optionId),
      ),
    );
  for (const pick of input.picks) {
    const market = markets.find((item) => item.id === pick.marketId);
    const option = options.find((item) => item.id === pick.optionId);
    if (
      !market ||
      market.occasionId !== input.occasionId ||
      market.status !== "OPEN" ||
      option?.marketId !== market.id
    ) {
      throw new DomainError(marketNotOpen);
    }
  }
}

/** Lo devuelto ya volvió al saldo y no cuenta contra el tope del partido. */
async function assertWithinCap(
  ctx: CommandContext,
  personId: string,
  input: Pick<Ticket, "occasionId" | "stake">,
): Promise<void> {
  const cap = await getMatchCap(ctx.tx);
  if (cap === null) throw new DomainError(capNotSet);
  const [spent] = await ctx.tx
    .select({ total: sql<number>`coalesce(sum(${predictionTicket.stake}), 0)::int` })
    .from(predictionTicket)
    .where(
      and(
        eq(predictionTicket.personId, personId),
        eq(predictionTicket.occasionId, input.occasionId),
        ne(predictionTicket.status, "REFUNDED"),
      ),
    );
  const used = spent?.total ?? 0;
  if (used + input.stake > cap) {
    throw new DomainError(t("T-5153", { n: Math.max(cap - used, 0) }), "stake");
  }
}

/** Un pronóstico sencillo (una elección) o un parley (varias, de pronósticos del mismo partido). */
async function placePrediction(
  ctx: CommandContext,
  raw: TicketInput,
  now = new Date(),
): Promise<{ id: string }> {
  const input = ticketInputSchema.parse(raw);
  const personId = requireFound(ctx.actor.personId, notRegistered);
  // Primero el partido: los pronósticos se leen ya sin un cierre en curso, y el cierre que llegue
  // después espera a esta apuesta y la liquida o la devuelve.
  await lockMatch(ctx, input.occasionId);
  const match = await athleticMatch(input.occasionId);
  if (match.startsAt <= now) throw new DomainError(matchStarted);
  if (!(await hasCheckedIn(input.occasionId, personId))) throw new DomainError(notRegistered);
  await assertPicks(ctx, input);
  const { id: termId } = requireFound(await getCurrentTerm());
  // Uno a la vez por persona: dos pronósticos simultáneos no gastan el mismo saldo ni el mismo tope.
  await shortAdvisoryLock(ctx.tx, `prediction:${personId}`);
  await assertWithinCap(ctx, personId, input);
  if ((await balanceFor(personId, termId, ctx.tx)) < input.stake) {
    throw new DomainError(notEnoughPoints, "stake");
  }
  const ticket = await writtenRow(
    ctx.tx
      .insert(predictionTicket)
      .values({ occasionId: input.occasionId, personId, termId, stake: input.stake })
      .returning({ id: predictionTicket.id }),
  );
  await ctx.tx
    .insert(predictionPick)
    .values(input.picks.map((pick) => ({ ticketId: ticket.id, ...pick })));
  await recordPredictionEntry(ctx, {
    personId,
    termId,
    kind: "PREDICTION_STAKE",
    points: -input.stake,
    ticketId: ticket.id,
    reason: reasonFor("PREDICTION_STAKE", match.title),
  });
  await ctx.audit({
    action: "prediction.placed",
    entityType: "prediction_ticket",
    entityId: ticket.id,
    after: { occasionId: input.occasionId, stake: input.stake, picks: input.picks },
  });
  return ticket;
}

export function marketStatusLabel(status: MarketRow["status"]): string {
  return tLabels("T-5148", PREDICTION_MARKET_STATUSES)[status] ?? status;
}

export function ticketStatusLabel(status: TicketRow["status"]): string {
  return tLabels("T-5151", PREDICTION_TICKET_STATUSES)[status] ?? status;
}

export function setMatchCapAs(actor: Actor, cap: number): Promise<void> {
  return runCommand(actor, (ctx) => setMatchCap(ctx, cap));
}

export function createMarketAs(actor: Actor, input: MarketInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => createMarket(ctx, input));
}

export function openMarketAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, (ctx) => openMarket(ctx, id));
}

export function resolveMarketAs(actor: Actor, id: string, optionId: string): Promise<void> {
  return runCommand(actor, (ctx) => resolveMarket(ctx, id, optionId));
}

export function cancelMarketAs(actor: Actor, id: string): Promise<void> {
  return runCommand(actor, (ctx) => cancelMarket(ctx, id));
}

export function placePredictionAs(actor: Actor, input: TicketInput): Promise<{ id: string }> {
  return runCommand(actor, (ctx) => placePrediction(ctx, input));
}
