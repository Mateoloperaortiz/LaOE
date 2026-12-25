import { randomInt } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type CommandContext, type Executor, runCommand } from "@/db/tx";
import { eventOf } from "@/domain-events/define";
import { wordleCompleted } from "@/domain-events/participation";
import { t } from "@/shared/copy";
import { logger } from "@/shared/log";
import { wordleAttempt, wordleGame } from "../schema";
import type { SubmitWordleInput, TodayWordle, WordleGameView, WordleResult } from "../wordle-types";
import {
  type DailyGameRules,
  gameRequestId,
  lockDailyGame,
  type MemberActor,
  readSnapshot,
  readToday,
  refusalToContinue,
  startDailyGame,
  visibleStatus,
} from "./daily-game-guard";
import { nextDayAt } from "./gamification-pure";
import { creditGame } from "./ledger";
import {
  hasWordleDictionary,
  isWordleGuess,
  WORDLE_ANSWERS,
  WORDLE_DICTIONARY_VERSION,
} from "./wordle-dictionary";
import {
  isWordleWord,
  normalizeWordleGuess,
  scoreWordleGuess,
  WORDLE_MAX_ATTEMPTS,
  WORDLE_RULES_VERSION,
  wordleReward,
} from "./wordle-pure";

type GameRow = typeof wordleGame.$inferSelect;
type AttemptRow = typeof wordleAttempt.$inferSelect;

const submitSchema = z.object({
  gameId: z.string().min(1).max(80),
  guess: z.string().min(1).max(40),
  requestId: gameRequestId,
  expectedAttempt: z.number().int().min(1).max(WORDLE_MAX_ATTEMPTS),
});

/** Lo que el Wordle le declara a la guardia de la partida diaria (ADR-119). */
const DAILY_RULES = {
  // Serializa solamente la asignación: respuestas únicas por día para toda la comunidad.
  lock: { key: "wordle-day", per: "DAY" },
  startWhenClosed: "SAVED_FIRST",
  expiredAndClosed: "TERM_CLOSED",
  movedTerm: "EXPIRED",
} as const satisfies DailyGameRules;

async function attemptsFor(gameId: string, exec: Executor): Promise<AttemptRow[]> {
  return exec
    .select()
    .from(wordleAttempt)
    .where(eq(wordleAttempt.gameId, gameId))
    .orderBy(asc(wordleAttempt.ordinal));
}

/** Proyección explícita: nunca devolver una fila de juego privada con spread. */
function gameView(row: GameRow, attempts: AttemptRow[], now: Date, ended = false): WordleGameView {
  const status = ended && row.status === "IN_PROGRESS" ? "EXPIRED" : visibleStatus(row, now);
  return {
    id: row.id,
    day: row.day,
    termId: row.termId,
    status,
    attempts: attempts.map(({ ordinal, guess, feedback }) => ({ ordinal, guess, feedback })),
    points: status === "WON" ? wordleReward(attempts.length) : 0,
    answer: status === "IN_PROGRESS" ? null : row.answer,
    nextAvailableAt: nextDayAt(row.day),
  };
}

/** Lectura sin crear partidas; el personId siempre lo resuelve el servidor desde la sesión. */
export async function getTodayWordle(personId: string): Promise<TodayWordle> {
  return readToday(personId, async (db, { now, day, term, availability }) => {
    const [row] = await db
      .select()
      .from(wordleGame)
      .where(and(eq(wordleGame.personId, personId), eq(wordleGame.day, day)))
      .limit(1);
    const ended = Boolean(term?.pointsClosedAt) || row?.termId !== term?.id;
    return {
      day,
      nextAvailableAt: nextDayAt(day),
      termId: term?.id ?? null,
      availability,
      game: row ? gameView(row, await attemptsFor(row.id, db), now, ended) : null,
    };
  });
}

export async function startWordleAs(actor: MemberActor): Promise<WordleResult> {
  return runCommand(actor, async (ctx) => {
    const start = await startDailyGame(ctx, DAILY_RULES, {
      personId: actor.personId,
      now: () => new Date(),
      expectedDay: null,
    });
    if (!start.ok) return { ok: false, reason: start.reason };
    const { day, term, open, now } = start;
    const [existing] = await ctx.tx
      .select()
      .from(wordleGame)
      .where(and(eq(wordleGame.personId, actor.personId), eq(wordleGame.day, day)))
      .limit(1)
      .for("update");
    if (existing)
      return {
        ok: true,
        game: gameView(
          existing,
          await attemptsFor(existing.id, ctx.tx),
          now,
          !open || existing.termId !== term.id,
        ),
      };
    if (!open) return { ok: false, reason: "TERM_CLOSED" };
    const taken = await ctx.tx
      .select({ answer: wordleGame.answer })
      .from(wordleGame)
      .where(eq(wordleGame.day, day));
    const used = new Set(taken.map((row) => row.answer));
    const available = WORDLE_ANSWERS.filter((answer) => !used.has(answer));
    if (available.length === 0) {
      logger.error({ day, assigned: used.size }, "wordle.answer-pool-exhausted");
      return { ok: false, reason: "EXHAUSTED" };
    }
    const answer = available[randomInt(available.length)];
    if (!answer) throw new Error("No se pudo asignar la palabra de Wordle");
    const [created] = await ctx.tx
      .insert(wordleGame)
      .values({
        personId: actor.personId,
        termId: term.id,
        day,
        answer,
        dictionaryVersion: WORDLE_DICTIONARY_VERSION,
        rulesVersion: WORDLE_RULES_VERSION,
      })
      .returning();
    if (!created) throw new Error("No se pudo crear la partida de Wordle");
    await ctx.audit({
      action: "wordle.started",
      entityType: "wordle_game",
      entityId: created.id,
      after: { personId: actor.personId, day, termId: term.id },
    });
    return { ok: true, game: gameView(created, [], now) };
  });
}

async function expireGame(ctx: CommandContext, row: GameRow, now: Date): Promise<GameRow> {
  if (row.status !== "IN_PROGRESS") return row;
  await ctx.tx
    .update(wordleGame)
    .set({ status: "EXPIRED", completedAt: now })
    .where(eq(wordleGame.id, row.id));
  await ctx.audit({
    action: "wordle.expired",
    entityType: "wordle_game",
    entityId: row.id,
    after: { day: row.day, termId: row.termId },
  });
  return { ...row, status: "EXPIRED", completedAt: now };
}

/** Por qué una palabra bien formada no cuenta como el siguiente intento. */
function guessRefusal(row: GameRow, guess: string, isNext: boolean) {
  if (!isNext) return "STALE_ATTEMPT";
  if (row.rulesVersion !== WORDLE_RULES_VERSION || !hasWordleDictionary(row.dictionaryVersion))
    return "DICTIONARY_UNAVAILABLE";
  return isWordleGuess(guess, row.dictionaryVersion) ? null : "UNKNOWN_WORD";
}

async function saveAttempt(
  ctx: CommandContext,
  row: GameRow,
  { requestId, guess, ordinal }: Pick<AttemptRow, "requestId" | "guess" | "ordinal">,
  now: Date,
): Promise<{ status: GameRow["status"]; attempt: AttemptRow }> {
  const { personId, termId, day } = row;
  const won = guess === row.answer;
  const status = won ? "WON" : ordinal === WORDLE_MAX_ATTEMPTS ? "LOST" : "IN_PROGRESS";
  const feedback = scoreWordleGuess(guess, row.answer);
  const [attempt] = await ctx.tx
    .insert(wordleAttempt)
    .values({ gameId: row.id, ordinal, requestId, guess, feedback })
    .returning();
  if (!attempt) throw new Error("No se pudo guardar el intento de Wordle");
  await ctx.tx
    .update(wordleGame)
    .set({ status, completedAt: status === "IN_PROGRESS" ? null : now })
    .where(eq(wordleGame.id, row.id));
  const points = won ? wordleReward(ordinal) : 0;
  if (won) {
    await creditGame(ctx, {
      game: "WORDLE",
      runId: row.id,
      personId,
      termId,
      points,
      reason: t("T-1261", { fecha: day, intento: ordinal }),
    });
    await ctx.emit(
      eventOf(wordleCompleted, {
        personId,
        termId,
        gameId: row.id,
        day,
        attempts: ordinal,
        points,
      }),
    );
  }
  await ctx.audit({
    action: won ? "wordle.completed" : "wordle.attempted",
    entityType: "wordle_game",
    entityId: row.id,
    after: { personId, day, termId, ordinal, status, points },
  });
  return { status, attempt };
}

/** Toda regla, comparación y acreditación se decide en servidor bajo la misma transacción. */
export async function submitWordleGuessAs(
  actor: MemberActor,
  raw: SubmitWordleInput,
): Promise<WordleResult> {
  const parsed = submitSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "INVALID_INPUT" };
  const { gameId, requestId, expectedAttempt } = parsed.data;
  const guess = normalizeWordleGuess(parsed.data.guess);
  if (!isWordleWord(guess)) return { ok: false, reason: "INVALID_INPUT" };
  const own = and(eq(wordleGame.id, gameId), eq(wordleGame.personId, actor.personId));
  // Solo localiza el semestre. La propiedad y el estado vuelven a comprobarse bajo lock.
  const [ref] = await getDb()
    .select({ termId: wordleGame.termId })
    .from(wordleGame)
    .where(own)
    .limit(1);
  if (!ref) return { ok: false, reason: "NOT_FOUND" };
  return runCommand(actor, async (ctx) => {
    const open = await lockDailyGame(ctx, DAILY_RULES, {
      personId: actor.personId,
      termId: ref.termId,
    });
    const [row] = await ctx.tx.select().from(wordleGame).where(own).for("update");
    if (!row) return { ok: false, reason: "NOT_FOUND" };
    const attempts = await attemptsFor(row.id, ctx.tx);
    const now = new Date();
    const replay = attempts.find((attempt) => attempt.requestId === requestId);
    if (replay) {
      const game = gameView(row, attempts, now, !open);
      return replay.guess === guess && replay.ordinal === expectedAttempt
        ? { ok: true, game }
        : { ok: false, reason: "REQUEST_CONFLICT", game };
    }
    const game = gameView(row, attempts, now);
    if (row.status !== "IN_PROGRESS")
      return { ok: false, reason: row.status === "EXPIRED" ? "EXPIRED" : "FINISHED", game };
    const refusal = await refusalToContinue(ctx, DAILY_RULES, {
      personId: actor.personId,
      game: row,
      open,
      now,
    });
    // Sin elegibilidad la partida sigue abierta; vencida o con el semestre cerrado, termina.
    if (refusal === "NOT_ELIGIBLE") return { ok: false, reason: refusal, game };
    if (refusal) {
      const expired = await expireGame(ctx, row, now);
      return { ok: false, reason: refusal, game: gameView(expired, attempts, now) };
    }
    const ordinal = attempts.length + 1;
    const reason = guessRefusal(row, guess, ordinal === expectedAttempt);
    if (reason) return { ok: false, reason, game };
    const { status, attempt } = await saveAttempt(ctx, row, { requestId, guess, ordinal }, now);
    return { ok: true, game: gameView({ ...row, status }, [...attempts, attempt], now) };
  });
}

/** Historial propio para Mis datos. La respuesta de hoy sigue privada hasta finalizar. */
export async function listWordleGamesFor(personId: string): Promise<WordleGameView[]> {
  return readSnapshot(async (db) => {
    const games = await db
      .select()
      .from(wordleGame)
      .where(eq(wordleGame.personId, personId))
      .orderBy(desc(wordleGame.day));
    if (games.length === 0) return [];
    const attempts = await db
      .select()
      .from(wordleAttempt)
      .where(
        inArray(
          wordleAttempt.gameId,
          games.map((row) => row.id),
        ),
      )
      .orderBy(asc(wordleAttempt.ordinal));
    const now = new Date();
    return games.map((row) =>
      gameView(
        row,
        attempts.filter((attempt) => attempt.gameId === row.id),
        now,
      ),
    );
  });
}
