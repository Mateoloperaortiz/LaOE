import { expect, type Page } from "@playwright/test";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  applyGame2048Move,
  GAME2048_MAX_MOVES,
  game2048Reward,
  newGame2048,
} from "@/modules/participation/game2048-engine";
import type { Game2048Move } from "@/modules/participation/game2048-types";
import { game2048Run, pointEntry } from "@/modules/participation/schema";
import { t, tList } from "@/shared/copy";
import { copyExact, copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";

test.use({ storageState: "tests/e2e/.auth/member.json" });

const ORDER: Game2048Move[] = ["L", "U", "R", "D"];
const KEYS: Record<Game2048Move, string> = {
  U: "ArrowUp",
  D: "ArrowDown",
  L: "ArrowLeft",
  R: "ArrowRight",
};

/** Lee las dieciséis casillas del tablero tal como las muestra la página. */
async function board(page: Page): Promise<number[]> {
  return page
    .locator("#game2048 ol li span[aria-hidden='true']")
    .evaluateAll((cells) => cells.map((cell) => Number.parseInt(cell.textContent, 10) || 0));
}

/** Parejas de fichas iguales pegadas: mientras quede una, queda una jugada que junta. */
function pairs(board: readonly number[]): number {
  let total = 0;
  for (const [i, cell] of board.entries()) {
    if (cell === 0) continue;
    if (i % 4 < 3 && cell === board[i + 1]) total += 1;
    if (cell === board[i + 4]) total += 1;
  }
  return total;
}

/**
 * Elige dirección con el motor: `good` deja más casillas libres, y su contrario busca el tablero
 * sin jugadas, que es uno sin parejas que juntar y lleno.
 * La partida del test juega bien hasta cruzar el primer umbral y después se apura a terminar.
 */
function choose(board: number[], good: boolean): Game2048Move | null {
  let best: { move: Game2048Move; value: number } | null = null;
  for (const move of ORDER) {
    const next = applyGame2048Move(
      { board, score: 0, maxTile: 0, moves: 0, over: false, rng: [1, 2, 3, 4] },
      move,
    );
    if (!next) continue;
    const free = next.board.filter((cell) => cell === 0).length;
    const value: number = good ? free * 100 + next.score : -(pairs(next.board) * 100 + free * 10);
    if (!best || value > best.value) best = { move, value };
  }
  return best?.move ?? null;
}

async function visibleScore(page: Page): Promise<number> {
  const text = await page.locator("#game2048").getByText(copyExact("T-2640")).innerText();
  return Number.parseInt(text.replace(/\D/g, ""), 10) || 0;
}

/**
 * Juega bien hasta pasar `threshold` y después se apura a dejar el tablero sin jugadas; con `threshold`
 * 0 lo busca desde el principio. Cuando ya no hay jugada, el tablero se cierra solo y se guarda.
 *
 * Ninguna de las dos maneras asegura el resultado, porque la semilla la reparte el servidor: en
 * 100.000 semillas (2026-10-09) jugar bien se quedó bajo el primer umbral de premio en el 2,4 %, y
 * jugar a cerrar no lo pasó en ninguna (844 puntos la más alta), que tampoco es una garantía. Lo
 * que salió se le pregunta a `closingForScore`.
 */
async function playToTheEnd(page: Page, threshold = 1_500, limit = 1_500): Promise<void> {
  const game = page.locator("#game2048");
  const start = game.getByRole("button", { name: t("T-2633") });
  // La partida nace en una transición: sin esperar los controles se leería un tablero vacío.
  await expect(game.getByRole("button", { name: tList("T-2639")[0] })).toBeVisible();
  let good = true;
  for (let step = 0; step < limit; step += 1) {
    if (await start.isVisible()) return;
    if (good && (await visibleScore(page)) >= threshold) good = false;
    const move = choose(await board(page), good);
    if (!move) break;
    await page.keyboard.press(KEYS[move]);
  }
  await expect(start).toBeVisible({ timeout: 15_000 });
}

/**
 * La partida nace en una transición: el botón responde antes de que llegue el tablero. Leerlo en
 * ese hueco da dieciséis ceros, `choose` no encuentra jugada y la prueba sigue sin haber jugado.
 */
async function startRun(page: Page): Promise<void> {
  const game = page.locator("#game2048");
  await game.getByRole("button", { name: t("T-2633") }).click();
  await expect(game.getByRole("button", { name: tList("T-2639")[0] })).toBeVisible();
}

async function runs() {
  return getDb().select().from(game2048Run);
}

async function credits() {
  return getDb().select().from(pointEntry).where(eq(pointEntry.kind, "GAME2048"));
}

/** La partida que la página acaba de cerrar. */
async function lastRun() {
  const [last] = await getDb()
    .select()
    .from(game2048Run)
    .orderBy(desc(game2048Run.createdAt))
    .limit(1);
  if (!last) throw new Error("No hay ninguna partida de 2048 guardada");
  return last;
}

/**
 * Comprueba el cierre de una partida sin suponer su premio: lee el puntaje que quedó en pantalla y
 * exige lo que le toca a ese puntaje, en la página y en la base. `alreadyCredited` son los GH Points
 * que el 2048 ya sumó hoy; devuelve los que sumó esta partida. Deja anotado qué caso vio la
 * corrida, porque no es el mismo cada vez.
 */
async function closingForScore(page: Page, alreadyCredited: number): Promise<number> {
  const score = await visibleScore(page);
  const reward = game2048Reward(score);
  // Con el crédito del día tomado, ningún puntaje vuelve a sumar.
  const gained = alreadyCredited > 0 ? 0 : reward;
  const caseOf =
    gained > 0
      ? `${score} puntos: suma ${gained}`
      : alreadyCredited > 0
        ? `${score} puntos, que pagarían ${reward}: hoy ya sumó ${alreadyCredited} y no suma otra vez`
        : `${score} puntos: no llega al primer umbral y el crédito del día sigue libre`;
  test.info().annotations.push({ type: "2048", description: caseOf });

  const last = await lastRun();
  expect(last.status, caseOf).toBe("FINISHED");
  expect(last.moveCount, caseOf).toBe(last.moves?.length);
  // El puntaje que muestra la página es el que el servidor calculó al rejugar, y el que guardó.
  expect(last.score, caseOf).toBe(score);
  expect(last.creditedPoints, caseOf).toBe(gained > 0 ? gained : null);
  const total = alreadyCredited + gained;
  expect(
    (await credits()).map((credit) => credit.points),
    caseOf,
  ).toEqual(total > 0 ? [total] : []);
  await expect(
    page.locator("#game2048").getByText(
      gained > 0
        ? t("T-2651", {
            premio: t(gained === 1 ? "T-3478" : "T-3479", { n: gained }),
          })
        : t(alreadyCredited > 0 ? "T-2653" : "T-2652"),
    ),
    caseOf,
  ).toBeVisible();
  return gained;
}

test("la biblioteca muestra los juegos y se llega desde GH Points", async ({ page }) => {
  await page.goto("/app/gh-points");
  await page.getByRole("link", { name: t("T-2625") }).click();
  await expect(page).toHaveURL(/\/app\/juegos$/);
  await expect(page.getByRole("heading", { name: t("T-2621"), level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: copyPattern("T-2626") })).toBeVisible();
  await expect(page.getByRole("link", { name: copyPattern("T-2628") })).toBeVisible();
  // Biblioteca completa; cada juego nuevo tiene su flujo en su propio spec.
  await expect(page.getByText(tList("T-2623")[0])).toHaveCount(5);
  await expectNoViolations(page);

  await page.getByRole("link", { name: copyPattern("T-2628") }).click();
  await expect(page).toHaveURL(/\/app\/juegos\/2048$/);
  await expect(page.getByRole("heading", { name: t("T-2628"), level: 1 })).toBeVisible();
});

test("cada partida real muestra el premio de su puntaje y el día acredita una sola vez", async ({
  page,
}) => {
  // Tres partidas de verdad son unas 360 jugadas (hasta 443 en 20.000 semillas simuladas con esta
  // misma estrategia), y cada una cuesta tres o cuatro idas al navegador. En local son 3 s; en el CI,
  // entre 19 y 25 s en seis corridas, y en la séptima (2026-10-12) cada ida tardó un tercio más y
  // se quedó sin los 30 s de siempre cuando todavía jugaba la tercera. El límite sale de esa cuenta
  // con un corredor el doble de lento, que da 69 s en el peor caso.
  test.setTimeout(90_000);
  await page.goto("/app/juegos/2048");
  // Leer no reparte semillas: la partida nace al pulsar.
  expect(await runs()).toHaveLength(0);

  // Un día de tres partidas. La primera se juega a cerrar el tablero cuanto antes, que se queda sin
  // premio y deja libre el crédito; las otras dos se juegan bien, y la que cierre con el crédito del
  // día ya tomado se guarda igual y no suma. Qué le toca a cada una lo dice su puntaje.
  let credited = 0;
  for (const [index, threshold] of [0, 1_500, 1_500].entries()) {
    // Con la página recargada, que hoy ya sumó sale de lo que guardó el servidor.
    if (index > 0) await page.reload();
    await startRun(page);
    expect(await runs()).toHaveLength(index + 1);
    await playToTheEnd(page, threshold);
    credited += await closingForScore(page, credited);
  }
});

test("recargar a mitad de partida la retoma donde iba", async ({ page }) => {
  await page.goto("/app/juegos/2048");
  const game = page.locator("#game2048");
  await startRun(page);
  let moves = 0;
  for (let step = 0; step < 12; step += 1) {
    const move = choose(await board(page), true);
    if (!move) break;
    await page.keyboard.press(KEYS[move]);
    moves += 1;
  }
  // Sin jugadas la comparación de abajo no probaría la retoma: un tablero vacío contra otro.
  expect(moves).toBe(12);
  const before = await board(page);
  const score = await game.getByText(copyExact("T-2640")).innerText();

  await page.reload();
  await game.getByRole("button", { name: t("T-2647") }).click();
  expect(await board(page)).toEqual(before);
  await expect(game.getByText(score, { exact: true })).toBeVisible();
  // Sigue siendo la misma partida: nunca hay dos abiertas.
  expect(await runs()).toHaveLength(1);
});

/** Los movimientos que llevan la semilla a un tablero al que no le queda jugada. */
function movesUntilFinished(seed: string): string {
  let state = newGame2048(seed);
  let moves = "";
  while (!state.over && moves.length < GAME2048_MAX_MOVES) {
    const step = ORDER.map((move) => ({ move, next: applyGame2048Move(state, move) })).find(
      (candidate) => candidate.next !== null,
    );
    if (!step?.next) break;
    state = step.next;
    moves += step.move;
  }
  return moves;
}

/** Recarga con la partida abierta en la casa y, en el navegador, un tablero al que no le queda jugada. */
async function resumeWithoutMoves(page: Page): Promise<void> {
  const open = await lastRun();
  await page.evaluate(
    ([runId, moves]) => window.localStorage.setItem("oe-2048", JSON.stringify({ runId, moves })),
    [open.id, movesUntilFinished(open.seed)],
  );
  await page.reload();
}

test("seguir un tablero retomado que ya terminó cierra la partida en vez de dejarla sin salida", async ({
  page,
}) => {
  await page.goto("/app/juegos/2048");
  const game = page.locator("#game2048");
  await startRun(page);
  // El cierre de una partida terminada no llegó a la casa y la persona recargó: la partida sigue
  // abierta allá y el navegador guarda los movimientos de un tablero al que no le queda jugada.
  await resumeWithoutMoves(page);
  await game.getByRole("button", { name: t("T-2647") }).click();
  // La salida: la partida se cierra con lo jugado, como la habría cerrado su última jugada.
  await expect(game.getByRole("button", { name: t("T-2633") })).toBeVisible();
  await closingForScore(page, 0);
  expect(await runs()).toHaveLength(1);
});

test("un cierre que la casa responde «ya terminó» suelta el tablero y deja empezar otra partida", async ({
  page,
}) => {
  await page.goto("/app/juegos/2048");
  const game = page.locator("#game2048");
  await startRun(page);
  // La persona recargó con un tablero al que no le queda jugada, guardado en el navegador...
  await resumeWithoutMoves(page);
  await expect(game.getByRole("button", { name: t("T-2647") })).toBeVisible();
  // ...y antes de decidir, cierra esa misma partida desde otra pestaña.
  const other = await page.context().newPage();
  await other.goto("/app/juegos/2048");
  const otherGame = other.locator("#game2048");
  await otherGame.getByRole("button", { name: t("T-2648") }).click();
  await expect(otherGame.getByRole("button", { name: t("T-2633") })).toBeVisible();
  await other.close();
  expect((await lastRun()).status).toBe("FINISHED");

  // «Seguir» en la primera pestaña manda el cierre de su tablero terminado y la casa responde que
  // esa partida ya terminó. Qué responde la casa no cambia.
  await game.getByRole("button", { name: t("T-2647") }).click();
  await expect(game.getByText(t("T-2656"))).toBeVisible();
  // La salida: el tablero suelta la partida, deja de estar en juego y se puede empezar otra.
  await expect(game.getByRole("button", { name: t("T-2633") })).toBeVisible();
  await expect(game.getByRole("button", { name: tList("T-2639")[0] })).toHaveCount(0);
  await startRun(page);
  expect(await runs()).toHaveLength(2);
});

test("en móvil se juega con los botones de dirección y sin desbordar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/juegos/2048");
  const game = page.locator("#game2048");
  await startRun(page);
  const before = await board(page);
  const [up, down, left, right] = tList("T-2639");
  for (const name of [left, up, right, down]) {
    await game.getByRole("button", { name: name }).click();
    if ((await board(page)).join() !== before.join()) break;
  }
  expect((await board(page)).join()).not.toBe(before.join());
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await expectNoViolations(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoViolations(page);
  await page.screenshot({ path: "test-results/2048-movil.png", fullPage: true });
});
