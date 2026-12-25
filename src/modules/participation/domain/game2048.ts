import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type CommandContext, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { game2048Completed } from "@/domain-events/participation";
import { t } from "@/shared/copy";
import {
  GAME2048_MAX_MOVES,
  GAME2048_RULES_VERSION,
  game2048Reward,
  isGame2048Moves,
  replayGame2048,
} from "../game2048-engine";
import type {
  Game2048Result,
  Game2048RunView,
  Game2048StartedView,
  Game2048StartResult,
  TodayGame2048,
} from "../game2048-types";
import { game2048Run } from "../schema";
import {
  type DailyGameRules,
  hasCreditedRun,
  lockDailyGame,
  type MemberActor,
  readToday,
  refusalToContinue,
  gameRequestId as requestId,
  startDailyGame,
  visibleStatus,
} from "./daily-game-guard";
import { nextDayAt } from "./gamification-pure";
import { creditGame } from "./ledger";

// 2048 diario (ADR-075). El servidor nunca lee un puntaje del cliente: reparte la semilla, recibe la
// lista de movimientos y rejuega la partida entera con el motor puro. Se puede jugar sin límite; el
// único parcial sobre `creditedAt` es lo que garantiza un solo crédito por día civil de Colombia.

type RunRow = typeof game2048Run.$inferSelect;

const startSchema = z.object({ requestId });
const finishSchema = z.object({
  runId: z.string().min(1).max(80),
  moves: z
    .string()
    .max(GAME2048_MAX_MOVES)
    .regex(/^[UDLR]*$/),
  requestId,
});

/** Lo que el 2048 le declara a la guardia de la partida diaria (ADR-119). */
const DAILY_RULES = {
  // Serializa por persona: el crédito del día y la partida abierta se deciden de a uno.
  lock: { key: "game2048", per: "PERSON" },
  startWhenClosed: "SAVED_FIRST",
  expiredAndClosed: "EXPIRED",
  movedTerm: "NOT_ELIGIBLE",
} as const satisfies DailyGameRules;

/** Proyección explícita: la semilla y la lista de movimientos no salen por aquí. */
function runView(row: RunRow, now: Date): Game2048RunView {
  return {
    id: row.id,
    day: row.day,
    status: visibleStatus(row, now),
    score: row.score,
    maxTile: row.maxTile,
    moveCount: row.moveCount,
    points: row.creditedPoints ?? 0,
  };
}

/** La semilla solo viaja a su dueño y solo para una partida abierta: con ella se reproduce el tablero. */
function startedView(row: RunRow, now: Date): Game2048StartedView {
  return { ...runView(row, now), seed: row.seed, rulesVersion: row.rulesVersion };
}

/** Lectura sin crear partidas; el personId siempre lo resuelve el servidor desde la sesión. */
export async function getTodayGame2048(personId: string): Promise<TodayGame2048> {
  return readToday(personId, async (db, { now, day, term, availability }) => {
    const mine = await db
      .select()
      .from(game2048Run)
      .where(eq(game2048Run.personId, personId))
      .orderBy(desc(game2048Run.createdAt));
    const open = mine.find((row) => row.status === "IN_PROGRESS" && row.day === day) ?? null;
    const credited = mine.find((row) => row.day === day && row.creditedAt !== null) ?? null;
    const best = mine
      .filter((row) => row.termId === term?.id)
      .reduce((top, row) => Math.max(top, row.score), 0);
    return {
      day,
      nextAvailableAt: nextDayAt(day),
      termId: term?.id ?? null,
      availability,
      open: open ? startedView(open, now) : null,
      credited: credited ? runView(credited, now) : null,
      best,
    };
  });
}

async function expireRun(ctx: CommandContext, row: RunRow, now: Date): Promise<RunRow> {
  if (row.status !== "IN_PROGRESS") {
    return row;
  }
  await ctx.tx
    .update(game2048Run)
    .set({ status: "EXPIRED", finishedAt: now })
    .where(eq(game2048Run.id, row.id));
  await ctx.audit({
    action: "game2048.expired",
    entityType: "game2048_run",
    entityId: row.id,
    after: { day: row.day, termId: row.termId },
  });
  return { ...row, status: "EXPIRED", finishedAt: now };
}

/** Empieza una partida, o devuelve la que quedó abierta hoy. Un GET nunca reparte una semilla. */
export async function startGame2048As(
  actor: MemberActor,
  input: unknown,
): Promise<Game2048StartResult> {
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "INVALID_INPUT" };
  }
  return runCommand(actor, async (ctx) => {
    const start = await startDailyGame(ctx, DAILY_RULES, {
      personId: actor.personId,
      now: () => new Date(),
      expectedDay: null,
    });
    if (!start.ok) {
      return { ok: false, reason: start.reason };
    }
    const { day, term: current, open, now } = start;
    const [existing] = await ctx.tx
      .select()
      .from(game2048Run)
      .where(and(eq(game2048Run.personId, actor.personId), eq(game2048Run.status, "IN_PROGRESS")))
      .limit(1)
      .for("update");
    // Repetir el requestId, o volver a pedir partida con una abierta de hoy, devuelve la misma.
    if (existing?.day === day) {
      return { ok: true, run: startedView(existing, now) };
    }
    if (existing) {
      await expireRun(ctx, existing, now);
    }
    if (!open) {
      return { ok: false, reason: "TERM_CLOSED" };
    }
    const [created] = await ctx.tx
      .insert(game2048Run)
      .values({
        personId: actor.personId,
        termId: current.id,
        day,
        seed: randomBytes(8).toString("hex"),
        rulesVersion: GAME2048_RULES_VERSION,
        startRequestId: parsed.data.requestId,
      })
      .returning();
    if (!created) {
      throw new Error("No se pudo crear la partida de 2048");
    }
    await ctx.audit({
      action: "game2048.started",
      entityType: "game2048_run",
      entityId: created.id,
      // La semilla no entra a la auditoría: reproduce el tablero entero.
      after: { personId: actor.personId, day, termId: current.id },
    });
    return { ok: true, run: startedView(created, now) };
  });
}

/** Lo que responde una partida ya cerrada: el mismo envío la repite, otro contenido se rechaza. */
function closedResult(
  row: RunRow,
  requestId: string,
  moves: string | null,
  now: Date,
): Game2048Result | null {
  if (row.finishRequestId === requestId) {
    return row.moves === moves
      ? { ok: true, run: runView(row, now) }
      : { ok: false, reason: "REQUEST_CONFLICT", run: runView(row, now) };
  }
  return row.status === "IN_PROGRESS"
    ? null
    : { ok: false, reason: "FINISHED", run: runView(row, now) };
}

/** Guarda la partida rejugada y acredita si alcanza el primer umbral y hoy no se ha acreditado. */
async function saveFinishedRun(
  ctx: CommandContext,
  row: RunRow,
  finish: {
    replay: NonNullable<ReturnType<typeof replayGame2048>>;
    moves: string | null;
    requestId: string;
    now: Date;
  },
): Promise<RunRow> {
  const { replay, moves, requestId, now } = finish;
  const { personId, termId, day } = row;
  const credited = await hasCreditedRun(ctx, game2048Run, personId, day);
  const points = credited ? 0 : game2048Reward(replay.score);
  const [saved] = await ctx.tx
    .update(game2048Run)
    .set({
      status: "FINISHED",
      moves,
      moveCount: replay.moves,
      score: replay.score,
      maxTile: replay.maxTile,
      finishedAt: now,
      finishRequestId: requestId,
      ...(points > 0 ? { creditedAt: now, creditedPoints: points } : {}),
    })
    .where(eq(game2048Run.id, row.id))
    .returning();
  if (!saved) {
    throw new Error("No se pudo guardar la partida de 2048");
  }
  const { score, maxTile } = replay;
  if (points > 0) {
    await creditGame(ctx, {
      game: "GAME2048",
      runId: row.id,
      personId,
      termId,
      points,
      reason: t("T-2654", { fecha: day, puntaje: score }),
    });
    await ctx.emit(
      eventOf(game2048Completed, { personId, termId, runId: row.id, day, score, maxTile, points }),
    );
  }
  await ctx.audit({
    action: points > 0 ? "game2048.credited" : "game2048.finished",
    entityType: "game2048_run",
    entityId: row.id,
    // Ni la semilla ni la lista de movimientos entran a la auditoría.
    after: { personId, day, termId, score, maxTile, moves: replay.moves, points },
  });
  return saved;
}

/**
 * Cierra la partida con la lista de movimientos: el servidor la rejuega desde su semilla y el
 * puntaje que sale de ahí es el único que vale.
 */
export async function finishGame2048As(
  actor: MemberActor,
  input: unknown,
): Promise<Game2048Result> {
  const parsed = finishSchema.safeParse(input);
  if (!parsed.success || !isGame2048Moves(parsed.data.moves)) {
    return { ok: false, reason: "INVALID_INPUT" };
  }
  const { runId, requestId } = parsed.data;
  // Un tablero que se cierra sin mover no tiene evidencia de movimientos.
  const moves = parsed.data.moves || null;
  const own = and(eq(game2048Run.id, runId), eq(game2048Run.personId, actor.personId));
  const [stored] = await getDb().select().from(game2048Run).where(own).limit(1);
  if (!stored) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  // Réplica antes de gastar CPU.
  const settled = closedResult(stored, requestId, moves, new Date());
  if (settled) {
    return settled;
  }
  // El replay corre fuera de la transacción: la semilla y los movimientos ya no cambian.
  const replay = replayGame2048(stored.seed, parsed.data.moves);
  if (!replay) {
    return { ok: false, reason: "INVALID_MOVES" };
  }

  return runCommand(actor, async (ctx) => {
    // El reloj se lee al llegar, antes de los candados.
    const now = new Date();
    const open = await lockDailyGame(ctx, DAILY_RULES, {
      personId: actor.personId,
      termId: stored.termId,
    });
    const [row] = await ctx.tx.select().from(game2048Run).where(own).limit(1).for("update");
    if (!row) {
      return { ok: false, reason: "NOT_FOUND" };
    }
    const closed = closedResult(row, requestId, moves, now);
    if (closed) {
      return closed;
    }
    const refusal = await refusalToContinue(ctx, DAILY_RULES, {
      personId: actor.personId,
      game: row,
      open,
      now,
    });
    if (refusal) {
      const expired = await expireRun(ctx, row, now);
      return { ok: false, reason: refusal, run: runView(expired, now) };
    }
    const saved = await saveFinishedRun(ctx, row, { replay, moves, requestId, now });
    return { ok: true, run: runView(saved, now) };
  });
}

/** Historial propio para Mis datos: sin semillas ni listas de movimientos. */
export async function listGame2048RunsFor(personId: string): Promise<Game2048RunView[]> {
  const now = new Date();
  const rows = await getDb()
    .select()
    .from(game2048Run)
    .where(eq(game2048Run.personId, personId))
    .orderBy(desc(game2048Run.day), desc(game2048Run.createdAt));
  return rows.map((row) => runView(row, now));
}
