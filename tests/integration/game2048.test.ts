import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/db/client";
import { isUniqueViolation } from "@/db/errors";
import { message } from "@/modules/comms/schema";
import { interaction } from "@/modules/crm/schema";
import { getGamerProfile } from "@/modules/participation";
import {
  finishGame2048As,
  getTodayGame2048,
  listGame2048RunsFor,
  startGame2048As,
} from "@/modules/participation/domain/game2048";
import { dayKeyFor } from "@/modules/participation/domain/gamification-pure";
import { balanceFor } from "@/modules/participation/domain/ledger";
import {
  applyGame2048Move,
  GAME2048_MAX_MOVES,
  game2048Reward,
  newGame2048,
} from "@/modules/participation/game2048-engine";
import type { Game2048Move } from "@/modules/participation/game2048-types";
import { game2048Run, pointEntry } from "@/modules/participation/schema";
import { auditLog, outbox } from "@/modules/system/schema";
import { term } from "@/modules/terms/schema";
import { seedMember, seedMembership, seedPerson, seedTerm } from "../factories";
import { playOut, SEED_OVER_THRESHOLD } from "../helpers/game2048";
import { drainOutbox, redeliver } from "../helpers/outbox";
import { warmPool } from "../helpers/pool";
import { db, truncateAll } from "./db";

/** Prefijo de una lista válida: sigue siendo válido, y sirve para quedarse bajo un puntaje. */
function prefixUnder(seed: string, limit: number): { moves: string; score: number } {
  const full = playOut(seed).moves;
  let state = newGame2048(seed);
  const kept: string[] = [];
  for (const move of full) {
    const next = applyGame2048Move(state, move as Game2048Move);
    if (!next || next.score >= limit) break;
    state = next;
    kept.push(move);
  }
  return { moves: kept.join(""), score: state.score };
}

/**
 * Abre la partida del día. Con `overThreshold` le pone la semilla fija —el cierre rejuega con la
 * guardada— después de comprobar que `playOut` la lleva sobre el primer umbral: si un cambio del
 * motor o de la heurística la deja debajo, la prueba falla aquí y no con un síntoma más adelante.
 */
async function openRun(personId: string, { overThreshold = false } = {}) {
  const result = await startGame2048As({ personId, ip: null }, { requestId: randomUUID() });
  if (!result.ok) throw new Error(result.reason);
  if (!overThreshold) return result.run;
  if (game2048Reward(playOut(SEED_OVER_THRESHOLD).state.score) === 0) {
    throw new Error("La semilla fija ya no pasa el primer umbral");
  }
  await db()
    .update(game2048Run)
    .set({ seed: SEED_OVER_THRESHOLD })
    .where(eq(game2048Run.id, result.run.id));
  return { ...result.run, seed: SEED_OVER_THRESHOLD };
}

async function seedOf(runId: string): Promise<string> {
  const [row] = await db()
    .select({ seed: game2048Run.seed })
    .from(game2048Run)
    .where(eq(game2048Run.id, runId));
  if (!row) throw new Error("Partida de prueba ausente");
  return row.seed;
}

/** Una partida completa de punta a punta; devuelve la partida guardada y lo que el motor calculó. */
async function playAndFinish(personId: string, options: { overThreshold?: boolean } = {}) {
  const run = await openRun(personId, options);
  const { state, moves } = playOut(run.seed);
  const requestId = randomUUID();
  const result = await finishGame2048As(
    { personId, ip: null },
    { runId: run.id, moves, requestId },
  );
  return { run, state, moves, result, requestId };
}

describe("2048 con replay verificado", () => {
  beforeEach(truncateAll);
  afterEach(() => vi.useRealTimers());
  afterAll(() => closeDb());

  it("leer no crea partidas y la semilla no sale del historial", async () => {
    const personId = await seedMember("g2048.lectura@eafit.edu.co");
    const before = await getTodayGame2048(personId);
    expect(before).toMatchObject({
      availability: "AVAILABLE",
      open: null,
      credited: null,
      best: 0,
    });
    expect(await db().select().from(game2048Run)).toHaveLength(0);

    const run = await openRun(personId);
    expect(run.seed).toMatch(/^[0-9a-f]{16}$/);
    // La partida abierta sí lleva la semilla a su dueño: sin ella no puede retomar el tablero.
    expect((await getTodayGame2048(personId)).open?.seed).toBe(run.seed);
    // El historial, en cambio, nunca la incluye: es lo que exporta `Mis datos`.
    const history = await listGame2048RunsFor(personId);
    expect(history).toHaveLength(1);
    expect(JSON.stringify(history)).not.toContain(run.seed);
    expect(Object.keys(history[0] ?? {})).not.toContain("moves");
  });

  it("empezar de cero cierra sin movimientos ni puntos y repetir el envío devuelve el mismo cierre", async () => {
    const personId = await seedMember("g2048.reinicio@eafit.edu.co");
    const run = await openRun(personId);
    const actor = { personId, ip: null };
    const input = { runId: run.id, moves: "", requestId: randomUUID() };
    const result = await finishGame2048As(actor, input);
    expect(result).toMatchObject({
      ok: true,
      run: { status: "FINISHED", moveCount: 0, points: 0 },
    });
    expect(await finishGame2048As(actor, input)).toEqual(result);
    expect(await finishGame2048As(actor, { ...input, moves: "U" })).toMatchObject({
      ok: false,
      reason: "REQUEST_CONFLICT",
    });
    expect((await openRun(personId)).id).not.toBe(run.id);
  });

  it("ni la semilla ni la lista de movimientos entran a la auditoría", async () => {
    const personId = await seedMember("g2048.auditoria@eafit.edu.co");
    const { run, moves, result } = await playAndFinish(personId);
    expect(result.ok).toBe(true);
    const audit = JSON.stringify(await db().select().from(auditLog));
    expect(audit).not.toContain(await seedOf(run.id));
    expect(audit).not.toContain(moves);
  });

  it("repetir el inicio devuelve la misma partida y la misma semilla", async () => {
    const personId = await seedMember("g2048.inicio@eafit.edu.co");
    const requestId = randomUUID();
    const one = await startGame2048As({ personId, ip: null }, { requestId });
    const two = await startGame2048As({ personId, ip: null }, { requestId });
    const three = await startGame2048As({ personId, ip: null }, { requestId: randomUUID() });
    if (!one.ok || !two.ok || !three.ok) throw new Error("inicio denegado");
    expect(two.run.id).toBe(one.run.id);
    expect(two.run.seed).toBe(one.run.seed);
    // Con una partida abierta de hoy, pedir otra devuelve la abierta: nunca hay dos a la vez.
    expect(three.run.id).toBe(one.run.id);
    expect(await db().select().from(game2048Run)).toHaveLength(1);
  });

  it("veinte inicios concurrentes dejan una sola partida", async () => {
    const personId = await seedMember("g2048.concurrencia-inicio@eafit.edu.co");
    await warmPool(10);
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        startGame2048As({ personId, ip: null }, { requestId: randomUUID() }),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await db().select().from(game2048Run)).toHaveLength(1);
  });

  it("acredita el puntaje que calcula el servidor, no el que manda el cliente", async () => {
    const personId = await seedMember("g2048.credito@eafit.edu.co");
    const { run, state, result } = await playAndFinish(personId, { overThreshold: true });
    if (!result.ok) throw new Error(result.reason);
    const expected = game2048Reward(state.score);
    expect(expected).toBeGreaterThan(0);
    expect(result.run.score).toBe(state.score);
    expect(result.run.maxTile).toBe(state.maxTile);
    expect(result.run.points).toBe(expected);
    expect(result.run.status).toBe("FINISHED");

    const entries = await db().select().from(pointEntry);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "GAME2048", game2048RunId: run.id, points: expected });
    expect(await balanceFor(personId, entries[0]?.termId ?? "")).toBe(0);
    expect(await getGamerProfile(personId, entries[0]?.termId ?? "")).toMatchObject({
      points: expected,
      participations: 1,
      activeDays: 1,
      rankingMetric: "POINTS",
    });

    const [row] = await db().select().from(game2048Run).where(eq(game2048Run.id, run.id));
    expect(row?.creditedAt).not.toBeNull();
    expect(row?.creditedPoints).toBe(expected);
    expect(row?.moveCount).toBe(state.moves);

    const events = await db().select().from(outbox);
    expect(events.filter((row) => row.eventType === "game2048.completed")).toHaveLength(1);
  });

  it("una lista de movimientos forjada no acredita nada", async () => {
    const personId = await seedMember("g2048.forjada@eafit.edu.co");
    const run = await openRun(personId);
    const { moves } = playOut(run.seed);
    // Un movimiento de más al final de una partida terminada es inerte: la lista deja de ser reproducible.
    const forged = await finishGame2048As(
      { personId, ip: null },
      { runId: run.id, moves: `${moves}L`, requestId: randomUUID() },
    );
    expect(forged).toEqual({ ok: false, reason: "INVALID_MOVES" });
    expect(await db().select().from(pointEntry)).toHaveLength(0);
    const [row] = await db().select().from(game2048Run).where(eq(game2048Run.id, run.id));
    expect(row?.status).toBe("IN_PROGRESS");
    expect(row?.moves).toBeNull();
  });

  it("rechaza caracteres ajenos y listas más largas que el tope", async () => {
    const personId = await seedMember("g2048.formato@eafit.edu.co");
    const run = await openRun(personId);
    for (const moves of ["LULX", "L".repeat(GAME2048_MAX_MOVES + 1)]) {
      expect(
        await finishGame2048As(
          { personId, ip: null },
          { runId: run.id, moves, requestId: randomUUID() },
        ),
      ).toEqual({ ok: false, reason: "INVALID_INPUT" });
    }
  });

  it("reenviar el mismo cierre devuelve lo guardado y no acredita dos veces", async () => {
    const personId = await seedMember("g2048.replay@eafit.edu.co");
    const { run, moves, result, requestId } = await playAndFinish(personId, {
      overThreshold: true,
    });
    if (!result.ok) throw new Error(result.reason);
    const other = await finishGame2048As(
      { personId, ip: null },
      { runId: run.id, moves, requestId },
    );
    expect(other).toEqual(result);
    expect(await db().select().from(pointEntry)).toHaveLength(1);

    // El mismo requestId con otro contenido se rechaza.
    const conflict = await finishGame2048As(
      { personId, ip: null },
      { runId: run.id, moves: moves.slice(0, 4), requestId },
    );
    expect(conflict.ok).toBe(false);
    expect(conflict.ok === false && conflict.reason).toBe("REQUEST_CONFLICT");
    expect(await db().select().from(pointEntry)).toHaveLength(1);
  });

  it("cerrar dos veces la misma partida con envíos distintos no duplica el premio", async () => {
    const personId = await seedMember("g2048.doble-cierre@eafit.edu.co");
    const run = await openRun(personId, { overThreshold: true });
    const { moves } = playOut(run.seed);
    const [one, two] = await Promise.all([
      finishGame2048As({ personId, ip: null }, { runId: run.id, moves, requestId: randomUUID() }),
      finishGame2048As({ personId, ip: null }, { runId: run.id, moves, requestId: randomUUID() }),
    ]);
    expect([one.ok, two.ok].filter(Boolean)).toHaveLength(1);
    const rejected = one.ok ? two : one;
    expect(rejected.ok === false && rejected.reason).toBe("FINISHED");
    expect(await db().select().from(pointEntry)).toHaveLength(1);
  });

  it("la segunda partida del día se guarda pero no acredita", async () => {
    const personId = await seedMember("g2048.una-por-dia@eafit.edu.co");
    const first = await playAndFinish(personId, { overThreshold: true });
    if (!first.result.ok) throw new Error(first.result.reason);
    expect(first.result.run.points).toBeGreaterThan(0);

    // La segunda también pasa el umbral: si no acredita, es por el crédito del día.
    const second = await playAndFinish(personId, { overThreshold: true });
    if (!second.result.ok) throw new Error(second.result.reason);
    expect(second.result.run.status).toBe("FINISHED");
    expect(game2048Reward(second.result.run.score)).toBeGreaterThan(0);
    expect(second.result.run.points).toBe(0);
    expect(await getGamerProfile(personId, await seedTerm())).toMatchObject({
      points: first.result.run.points,
      participations: 1,
      activeDays: 1,
    });

    expect(await db().select().from(pointEntry)).toHaveLength(1);
    const credited = (await db().select().from(game2048Run)).filter(
      (row) => row.creditedAt !== null,
    );
    expect(credited).toHaveLength(1);
    expect((await getTodayGame2048(personId)).credited?.id).toBe(first.run.id);
  });

  it("la base rechaza un segundo crédito del mismo día aunque se fuerce", async () => {
    const personId = await seedMember("g2048.unico@eafit.edu.co");
    const { run, result } = await playAndFinish(personId, { overThreshold: true });
    if (!result.ok) throw new Error(result.reason);
    const [row] = await db().select().from(game2048Run).where(eq(game2048Run.id, run.id));
    if (!row) throw new Error("partida ausente");
    // Sin una fila acreditada ese día el índice no tiene contra qué chocar y el INSERT pasaría.
    expect(row.creditedAt).not.toBeNull();
    await expect(
      db().insert(game2048Run).values({
        personId,
        termId: row.termId,
        day: row.day,
        seed: "0123456789abcdef",
        rulesVersion: row.rulesVersion,
        status: "FINISHED",
        startRequestId: randomUUID(),
        finishedAt: new Date(),
        creditedAt: new Date(),
        creditedPoints: 3,
      }),
    ).rejects.toSatisfy((error) =>
      isUniqueViolation(error, "game2048_run_person_day_credited_unique"),
    );
  });

  it("una partida bajo el primer umbral no consume el crédito del día", async () => {
    const personId = await seedMember("g2048.sin-umbral@eafit.edu.co");
    const run = await openRun(personId);
    const short = prefixUnder(run.seed, 1_000);
    expect(short.score).toBeLessThan(1_000);
    const weak = await finishGame2048As(
      { personId, ip: null },
      { runId: run.id, moves: short.moves, requestId: randomUUID() },
    );
    if (!weak.ok) throw new Error(weak.reason);
    expect(weak.run.points).toBe(0);
    expect(await db().select().from(pointEntry)).toHaveLength(0);

    // El crédito del día sigue libre: la siguiente partida sí acredita.
    const good = await playAndFinish(personId, { overThreshold: true });
    if (!good.result.ok) throw new Error(good.result.reason);
    expect(good.result.run.points).toBeGreaterThan(0);
    expect(await db().select().from(pointEntry)).toHaveLength(1);
  });

  it("cruzar la medianoche vence la partida y no acredita", async () => {
    const personId = await seedMember("g2048.medianoche@eafit.edu.co");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T23:00:00Z"));
    const run = await openRun(personId);
    const { moves } = playOut(run.seed);
    // 05:00 UTC es la medianoche de Colombia: ya es otro día del juego.
    vi.setSystemTime(new Date("2027-01-01T06:00:00Z"));
    const result = await finishGame2048As(
      { personId, ip: null },
      { runId: run.id, moves, requestId: randomUUID() },
    );
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBe("EXPIRED");
    expect(await db().select().from(pointEntry)).toHaveLength(0);
    const [row] = await db().select().from(game2048Run).where(eq(game2048Run.id, run.id));
    expect(row?.status).toBe("EXPIRED");
    expect(row?.creditedAt).toBeNull();
  });

  it("con los puntos del semestre cerrados la partida vence sin acreditar", async () => {
    const personId = await seedMember("g2048.cerrado@eafit.edu.co");
    const run = await openRun(personId);
    const { moves } = playOut(run.seed);
    const [row] = await db().select().from(game2048Run).where(eq(game2048Run.id, run.id));
    await db()
      .update(term)
      .set({ pointsClosedAt: new Date() })
      .where(eq(term.id, row?.termId ?? ""));
    const result = await finishGame2048As(
      { personId, ip: null },
      { runId: run.id, moves, requestId: randomUUID() },
    );
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBe("TERM_CLOSED");
    expect(await db().select().from(pointEntry)).toHaveLength(0);
    expect((await getTodayGame2048(personId)).availability).toBe("TERM_CLOSED");
  });

  it("quien no es activo ni honorario no puede jugar", async () => {
    const termId = await seedTerm();
    const personId = await seedPerson("g2048.licencia@eafit.edu.co");
    await seedMembership(personId, termId, "ON_LEAVE");
    expect((await getTodayGame2048(personId)).availability).toBe("NOT_ELIGIBLE");
    const result = await startGame2048As({ personId, ip: null }, { requestId: randomUUID() });
    expect(result).toEqual({ ok: false, reason: "NOT_ELIGIBLE" });
    expect(await db().select().from(game2048Run)).toHaveLength(0);
  });

  it("una partida ajena responde como inexistente", async () => {
    const mine = await seedMember("g2048.duena@eafit.edu.co");
    const foreign = await seedMember("g2048.ajena@eafit.edu.co");
    const run = await openRun(mine);
    const { moves } = playOut(run.seed);
    const result = await finishGame2048As(
      { personId: foreign, ip: null },
      { runId: run.id, moves, requestId: randomUUID() },
    );
    expect(result).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await db().select().from(pointEntry)).toHaveLength(0);
  });

  it("acreditar produce una sola interacción CRM al reentregar el evento y no manda push", async () => {
    const personId = await seedMember("g2048.crm@eafit.edu.co");
    const { result } = await playAndFinish(personId, { overThreshold: true });
    if (!result.ok) throw new Error(result.reason);
    await drainOutbox();

    await redeliver("game2048.completed");

    const timeline = await db()
      .select()
      .from(interaction)
      .where(eq(interaction.personId, personId));
    expect(timeline).toHaveLength(1);
    expect(timeline[0]?.kind).toBe("PARTICIPATION");
    expect(timeline[0]?.summary).toContain("2048");
    // El juego no manda push: el único aviso diario de la casa es el del Wordle (ADR-074).
    expect(await db().select().from(message)).toHaveLength(0);
  });

  it("el mejor puntaje del semestre acompaña la lectura del día", async () => {
    const personId = await seedMember("g2048.mejor@eafit.edu.co");
    const { state } = await playAndFinish(personId);
    const today = await getTodayGame2048(personId);
    expect(today.best).toBe(state.score);
    expect(today.day).toBe(dayKeyFor(new Date()));
    expect(
      await db()
        .select()
        .from(game2048Run)
        .where(and(eq(game2048Run.personId, personId), eq(game2048Run.status, "IN_PROGRESS"))),
    ).toHaveLength(0);
  });
});
