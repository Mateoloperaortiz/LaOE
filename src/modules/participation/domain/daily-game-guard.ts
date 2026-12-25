import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import type { Actor, CommandContext, Executor } from "@/db/tx";
import { getMembershipRef } from "@/modules/people";
import { findTermContaining } from "@/modules/terms";
import type { DailyGameRefusal, DailyGameToday } from "../daily-game-types";
import type { colorRun, game2048Run, sudokuRun } from "../schema";
import { dayKeyFor, nextDayAt } from "./gamification-pure";
import { lockTermIfOpen } from "./locks";

// La guardia de la partida diaria (ADR-119): el día, el término, los candados, la elegibilidad y el
// vencimiento, en un solo lugar para los juegos. Cada juego conserva su tabla, sus reglas y su
// vista. Es un módulo interno: no sale por `index.ts`.

export type MemberActor = Actor & { personId: string };

/** El identificador de reintento que manda la pantalla. */
export const gameRequestId = z.string().regex(/^[A-Za-z0-9_-]{8,80}$/);

type TermRow = NonNullable<Awaited<ReturnType<typeof findTermContaining>>>;

type ContinueRefusal = Exclude<DailyGameRefusal, "NO_TERM">;

/**
 * Lo que un juego le declara a la guardia. Los campos que no son el candado son conductas distintas
 * entre los juegos que ninguna ADR decidió: se conservan declaradas, con su prueba
 * (`tests/integration/game-daily-guard.test.ts`), hasta cerrar las decisiones abiertas 49 y 50.
 */
export interface DailyGameRules {
  /**
   * El candado consultivo propio, `<key>:<persona o día>`. `PERSON` serializa las partidas de una
   * persona, al empezar y al seguir; `DAY`, el reparto del día entre todas, solo al empezar.
   */
  lock:
    | { key: "wordle-day"; per: "DAY" }
    | { key: "game2048" | "sudoku" | "panal" | "color"; per: "PERSON" };
  /**
   * Empezar con el semestre cerrado: `REFUSE` responde TERM_CLOSED sin mirar la partida guardada;
   * `SAVED_FIRST` sigue con `open` en falso y el juego decide.
   */
  startWhenClosed: "REFUSE" | "SAVED_FIRST";
  /** Seguir con el día vencido y el semestre cerrado a la vez: la razón que gana (decisión 50). */
  expiredAndClosed: "EXPIRED" | "TERM_CLOSED";
  /** Seguir hoy, con los puntos abiertos, cuando hoy ya no cae en el término de la partida (decisión 50). */
  movedTerm: ContinueRefusal;
}

type DailyGameStart =
  | { ok: false; reason: DailyGameRefusal }
  | { ok: true; day: string; term: TermRow; open: boolean; now: Date };

/** Activos y honorarios (ADR-075). Se relee en cada comando: no se confía en el actor. */
async function isEligibleToPlay(personId: string, exec: Executor): Promise<boolean> {
  const membership = await getMembershipRef(personId, exec);
  return membership?.status === "ACTIVE" || membership?.status === "HONORARY";
}

interface TodayInGame {
  now: Date;
  day: string;
  term: TermRow | null;
  header: DailyGameToday;
}

/** Varias lecturas sobre el mismo snapshot, aunque otro dispositivo termine la partida al leer. */
export function readSnapshot<T>(read: (db: Executor) => Promise<T>): Promise<T> {
  return getDb().transaction(read, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

/** Lectura de la pantalla de hoy, sin crear partidas. */
export function readToday<T>(
  personId: string,
  read: (db: Executor, today: TodayInGame) => Promise<T>,
): Promise<T> {
  const now = new Date();
  const day = dayKeyFor(now);
  return readSnapshot(async (db) => {
    const term = await findTermContaining(day, db);
    const eligible = await isEligibleToPlay(personId, db);
    const header = {
      day,
      nextAvailableAt: nextDayAt(day),
      termId: term?.id ?? null,
      availability: availabilityOf(term, eligible),
    };
    return read(db, { now, day, term, header });
  });
}

function availabilityOf(term: TermRow | null, eligible: boolean): DailyGameToday["availability"] {
  if (!eligible) return "NOT_ELIGIBLE";
  if (!term) return "NO_TERM";
  return term.pointsClosedAt ? "TERM_CLOSED" : "AVAILABLE";
}

/** Una partida en curso de otro día se muestra vencida aunque nadie la haya cerrado. */
export function visibleStatus<S extends string>(
  row: { status: S; day: string },
  now: Date,
): S | "EXPIRED" {
  return row.status === "IN_PROGRESS" && row.day !== dayKeyFor(now) ? "EXPIRED" : row.status;
}

type RunTable = typeof game2048Run | typeof sudokuRun | typeof colorRun;

/** Las partidas de la persona, de la más nueva a la más vieja. */
export async function runsOf<T extends RunTable>(
  db: Executor,
  table: T,
  personId: string,
): Promise<T["$inferSelect"][]> {
  return db
    .select()
    .from(table as RunTable)
    .where(eq(table.personId, personId))
    .orderBy(desc(table.day), desc(table.createdAt));
}

/** Lo que la pantalla de hoy muestra de esas partidas: la abierta, la que premió y las del semestre. */
export async function todayRunsOf<T extends RunTable>(
  db: Executor,
  table: T,
  personId: string,
  { day, termId }: DailyGameToday,
) {
  const runs = await runsOf(db, table, personId);
  const today = runs.filter((row) => row.day === day);
  return {
    open: today.find((row) => row.status === "IN_PROGRESS"),
    credited: today.find((row) => row.creditedAt !== null),
    ofTerm: runs.filter((row) => row.termId === termId),
  };
}

/** La partida en curso de la persona, de cualquier día, con su fila tomada. */
export async function lockOpenRun<T extends RunTable>(
  ctx: CommandContext,
  table: T,
  personId: string,
): Promise<T["$inferSelect"] | undefined> {
  const [row] = await ctx.tx
    .select()
    .from(table as RunTable)
    .where(and(eq(table.personId, personId), eq(table.status, "IN_PROGRESS")))
    .limit(1)
    .for("update");
  return row;
}

/** Si la persona ya acreditó ese día: la partida se guarda igual, pero no acredita otra vez. */
export async function hasCreditedRun(
  ctx: CommandContext,
  table: RunTable,
  personId: string,
  day: string,
): Promise<boolean> {
  const [credited] = await ctx.tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.personId, personId), eq(table.day, day), isNotNull(table.creditedAt)))
    .limit(1);
  return credited !== undefined;
}

/** Lo que responde una partida ya cerrada: el mismo envío la repite, otro contenido se rechaza. */
export function closedAnswer(
  row: { status: string; finishRequestId: string | null },
  requestId: string,
  sameContent: boolean,
): { ok: true } | { ok: false; reason: "REQUEST_CONFLICT" | "FINISHED" } | null {
  if (row.finishRequestId === requestId) {
    return sameContent ? { ok: true } : { ok: false, reason: "REQUEST_CONFLICT" };
  }
  return row.status === "IN_PROGRESS" ? null : { ok: false, reason: "FINISHED" };
}

async function lockOwn(ctx: CommandContext, key: string, subject: string): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`${key}:${subject}`}, 0))`,
  );
}

/**
 * Para empezar la partida de hoy. Orden fijo: término (sin él, NO_TERM) → candado del término →
 * candado propio → reloj otra vez, por si los candados esperaron hasta otro día o la pantalla pedía
 * otro (EXPIRED) → elegibilidad → cierre.
 */
export async function startDailyGame(
  ctx: CommandContext,
  rules: DailyGameRules,
  {
    personId,
    now: clock = () => new Date(),
    expectedDay = null,
  }: {
    personId: string;
    now?: () => Date;
    /** El día que la pantalla mostraba, si el juego lo manda (el Panal). */
    expectedDay?: string | null;
  },
): Promise<DailyGameStart> {
  const day = dayKeyFor(clock());
  const current = await findTermContaining(day, ctx.tx);
  if (!current) {
    return { ok: false, reason: "NO_TERM" };
  }
  const open = await lockTermIfOpen(ctx.tx, current.id);
  await lockOwn(ctx, rules.lock.key, rules.lock.per === "DAY" ? day : personId);
  const now = clock();
  if (dayKeyFor(now) !== day || (expectedDay !== null && expectedDay !== day)) {
    return { ok: false, reason: "EXPIRED" };
  }
  if (!(await isEligibleToPlay(personId, ctx.tx))) {
    return { ok: false, reason: "NOT_ELIGIBLE" };
  }
  if (!open && rules.startWhenClosed === "REFUSE") {
    return { ok: false, reason: "TERM_CLOSED" };
  }
  return { ok: true, day, term: current, open, now };
}

/**
 * Para seguir o cerrar una partida guardada: toma el término de la partida y después el candado
 * propio, y dice si los puntos del término siguen abiertos. El juego lee su fila después.
 */
export async function lockDailyGame(
  ctx: CommandContext,
  rules: DailyGameRules,
  game: { personId: string; termId: string },
): Promise<boolean> {
  const open = await lockTermIfOpen(ctx.tx, game.termId);
  if (rules.lock.per === "PERSON") {
    await lockOwn(ctx, rules.lock.key, game.personId);
  }
  return open;
}

/** Solo el candado propio, para el comando que no escribe nada que el cierre congele (abandonar). */
export async function lockDailyGamePerson(
  ctx: CommandContext,
  rules: DailyGameRules & { lock: { per: "PERSON" } },
  personId: string,
): Promise<void> {
  await lockOwn(ctx, rules.lock.key, personId);
}

/**
 * Con la partida ya tomada: por qué no puede seguir, o `null` si puede. El instante lo trae el
 * juego: cuándo lo lee es conducta suya.
 */
export async function refusalToContinue(
  ctx: CommandContext,
  rules: DailyGameRules,
  {
    game,
    open,
    now,
  }: { game: { personId: string; day: string; termId: string }; open: boolean; now: Date },
): Promise<ContinueRefusal | null> {
  const today = dayKeyFor(now);
  const closedWins = !open && rules.expiredAndClosed === "TERM_CLOSED";
  if (game.day !== today && !closedWins) {
    return "EXPIRED";
  }
  if (!open) {
    return "TERM_CLOSED";
  }
  if ((await findTermContaining(today, ctx.tx))?.id !== game.termId) {
    return rules.movedTerm;
  }
  if (!(await isEligibleToPlay(game.personId, ctx.tx))) {
    return "NOT_ELIGIBLE";
  }
  return null;
}
