import { expect, type Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { pointEntry, sudokuRun } from "@/modules/participation/schema";
import { t, tList } from "@/shared/copy";
import { copyExact, copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";

test.use({ storageState: "tests/e2e/.auth/member.json" });

const [EASY, MEDIUM, HARD] = tList("T-2681");
const [UNASSISTED, ASSISTED] = tList("T-2683");
type Difficulty = typeof EASY | typeof MEDIUM | typeof HARD;
type Mode = typeof UNASSISTED | typeof ASSISTED;

async function runs() {
  return getDb().select().from(sudokuRun).orderBy(sudokuRun.createdAt);
}

async function credits() {
  return getDb().select().from(pointEntry).where(eq(pointEntry.kind, "SUDOKU"));
}

/** La opción es un radio oculto dentro de su etiqueta: se elige pulsando la etiqueta. */
function option(page: Page, name: Difficulty | Mode) {
  return page.locator("#sudoku label").filter({ hasText: new RegExp(`^${name}`) });
}

/**
 * Abre el juego y espera a que React tome el formulario. Los radios son controlados: un clic que
 * llega antes de la hidratación se pierde cuando React repone su estado inicial, y la prueba
 * empezaría un Fácil creyendo que pidió un Difícil. La marca es la que React deja en el nodo.
 */
async function open(page: Page) {
  await page.goto("/app/juegos/sudoku");
  await page.waitForFunction(() => {
    const node = document.querySelector("#sudoku form, #sudoku button");
    return node !== null && Object.keys(node).some((key) => key.startsWith("__reactProps$"));
  });
}

function cellInput(page: Page, cell: number) {
  const row = Math.floor(cell / 9) + 1;
  const column = (cell % 9) + 1;
  return page.getByRole("gridcell", { name: copyExact("T-2697", { fila: row, columna: column }) });
}

/**
 * El tablero nace en una transición: el botón responde antes de que llegue la grilla. Devuelve la
 * fila de la base, que es lo único que conoce la solución: la prueba juega con ella, como la de
 * integración, así que ningún crédito depende de la suerte ni de un solver propio.
 */
async function start(page: Page, difficulty: Difficulty, mode: Mode) {
  const game = page.locator("#sudoku");
  await option(page, difficulty).click();
  await option(page, mode).click();
  await game
    .getByRole("button", {
      name: new RegExp(`${copyExact("T-2687").source}|${copyExact("T-2711").source}`),
    })
    .click();
  await expect(page.getByRole("grid", { name: t("T-2696") })).toBeVisible();
  const run = (await runs()).at(-1);
  if (!run || run.status !== "IN_PROGRESS") throw new Error("La partida no nació");
  return run;
}

/** Escribe con el teclado físico las casillas vacías, menos las que se pidan dejar. */
async function resolver(
  page: Page,
  run: { givens: string; solution: string },
  leaveOut: number[] = [],
) {
  for (let cell = 0; cell < 81; cell += 1) {
    if (run.givens[cell] !== "0" || leaveOut.includes(cell)) continue;
    await cellInput(page, cell).click();
    await page.keyboard.press(run.solution[cell] as string);
  }
}

function emptyCells(givens: string): number[] {
  return Array.from(givens, (digit, cell) => (digit === "0" ? cell : -1)).filter(
    (cell) => cell >= 0,
  );
}

test("la biblioteca suma la tarjeta del Sudoku", async ({ page }) => {
  await page.goto("/app/juegos");
  await expect(page.getByRole("link", { name: copyPattern("T-2675") })).toBeVisible();
  await expect(page.getByText(tList("T-2623")[0])).toHaveCount(5);
  await expectNoViolations(page);
  await page.getByRole("link", { name: copyPattern("T-2675") }).click();
  await expect(page).toHaveURL(/\/app\/juegos\/sudoku$/);
  await expect(page.getByRole("heading", { name: t("T-2675"), level: 1 })).toBeVisible();
  // Leer no reparte tableros: la partida nace al pulsar.
  expect(await runs()).toHaveLength(0);
});

test("un Difícil sin ayudas acredita 6 sin que la solución llegue al navegador", async ({
  page,
}) => {
  // Los cuerpos se leen desde Node con `route.fetch`: `response.text()` depende del búfer del
  // navegador y en el runner de CI devolvió vacío para las acciones, lo que dejaba esta prueba
  // comprobando nada. Por eso también se exige abajo que el inicio haya traído las dadas.
  const bodies: string[] = [];
  // Solo los POST de las acciones del juego. La página y sus refrescos siguen su camino: retenerlos
  // retrasa la hidratación y confunde al cliente de Next; lo que mandan se lee aparte, más abajo.
  await page.route(
    (url) => url.pathname === "/app/juegos/sudoku",
    async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      bodies.push(await response.text());
      await route.fulfill({ response });
    },
  );
  await open(page);
  const game = page.locator("#sudoku");
  await expect(game.getByText(t("T-2685"))).toBeVisible();
  await option(page, HARD).click();
  await expect(game.getByText(t("T-2686", { premio: t("T-3479", { n: 6 }) }))).toBeVisible();
  const run = await start(page, HARD, UNASSISTED);
  expect(run).toMatchObject({ difficulty: "HARD", assisted: false });
  // Sin ayudas no hay botón de pista ni marca de error.
  await expect(game.getByRole("button", { name: tList("T-2701")[3] })).toHaveCount(0);

  // Un repetido se marca solo: son las reglas, no la solución.
  const [first] = emptyCells(run.givens);
  if (first === undefined) throw new Error("Tablero sin casillas vacías");
  const row = Math.floor(first / 9) * 9;
  const repeated = Array.from({ length: 9 }, (_, i) => run.givens[row + i]).find((d) => d !== "0");
  await cellInput(page, first).click();
  await page.keyboard.press(repeated as string);
  await expect(cellInput(page, first)).toHaveAccessibleName(new RegExp(`${tList("T-2698")[2]}$`));
  await expect(game.getByText(`El ${repeated} ya está en esa fila, columna o caja.`)).toBeVisible();

  // Con la partida abierta, lo que el servidor manda para pintar la página trae las dadas y nada
  // más. Se lee del DOM tras recargar: ahí quedan los datos que Next incrusta para hidratar.
  await page.reload();
  await expect(game.getByRole("button", { name: t("T-2692") })).toBeVisible();
  const content = await page.content();
  expect(content).toContain(run.givens);
  expect(content).not.toContain(run.solution);
  expect(content).not.toContain(run.seed);
  await game.getByRole("button", { name: t("T-2692") }).click();

  await resolver(page, run);
  await expect(game.getByText(t("T-2708", { premio: t("T-3479", { n: 6 }) }))).toBeVisible({
    timeout: 15_000,
  });
  const [saved] = await runs();
  expect(saved).toMatchObject({ status: "SOLVED", creditedPoints: 6 });
  expect(await credits()).toHaveLength(1);

  // Ni el HTML ni las respuestas de las acciones trajeron la solución ni la semilla.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const seen = [await page.content(), ...bodies].join("\n");
  // El inicio y el cierre, como mínimo, y ninguno vacío: la comprobación no pasa en vacío.
  expect(bodies.length).toBeGreaterThanOrEqual(2);
  expect(bodies.every((body) => body.length > 0)).toBe(true);
  expect(bodies.some((body) => body.includes(run.givens))).toBe(true);
  expect(seen).not.toContain(run.solution);
  expect(seen).not.toContain(run.seed);

  // El segundo tablero del día se resuelve igual y se guarda, pero no acredita otra vez.
  const second = await start(page, EASY, UNASSISTED);
  await resolver(page, second);
  await expect(game.getByText(t("T-2709"))).toBeVisible({
    timeout: 15_000,
  });
  expect(await runs()).toHaveLength(2);
  expect(await credits()).toHaveLength(1);
  await expect(game.getByText(t("T-2720"))).toBeVisible();
});

test("con ayudas marca el error al instante, da pistas y paga la mitad", async ({ page }) => {
  await open(page);
  const game = page.locator("#sudoku");
  await option(page, ASSISTED).click();
  await expect(game.getByText(t("T-2686", { premio: t("T-3478", { n: 1 }) }))).toBeVisible();
  const run = await start(page, EASY, ASSISTED);
  expect(run).toMatchObject({ difficulty: "EASY", assisted: true });
  const [one, other] = emptyCells(run.givens);
  if (one === undefined || other === undefined) throw new Error("Tablero sin casillas vacías");

  // Un dígito que no es el de la solución se marca al instante, con su aviso.
  const bad = String((Number(run.solution[one]) % 9) + 1);
  await cellInput(page, one).click();
  await page.keyboard.press(bad);
  await expect(cellInput(page, one)).toHaveAccessibleName(new RegExp(`${tList("T-2698")[3]}$`));
  await expect(cellInput(page, one)).toHaveAttribute("aria-invalid", "true");
  // Borrarlo deja la casilla vacía: si se quedara, podría chocar con la pista de al lado.
  await page.keyboard.press("Backspace");
  await expect(cellInput(page, one)).toHaveAccessibleName(new RegExp(`${tList("T-2698")[0]}$`));

  // La pista revela la casilla elegida y la deja fija.
  await cellInput(page, other).click();
  await game.getByRole("button", { name: tList("T-2701")[3] }).click();
  await expect(cellInput(page, other)).toHaveAccessibleName(
    new RegExp(`: ${run.solution[other]}, pista$`),
  );
  await expect(cellInput(page, other)).toHaveAttribute("aria-readonly", "true");
  await page.keyboard.press(bad);
  await expect(cellInput(page, other)).toHaveAccessibleName(
    new RegExp(`: ${run.solution[other]}, pista$`),
  );

  await resolver(page, run, [other]);
  await expect(game.getByText(t("T-2708", { premio: t("T-3478", { n: 1 }) }))).toBeVisible({
    timeout: 15_000,
  });
  expect((await runs())[0]).toMatchObject({ status: "SOLVED", creditedPoints: 1 });
});

test("recargar conserva dígitos y notas, y abandonar deja elegir otra dificultad", async ({
  page,
}) => {
  await open(page);
  const game = page.locator("#sudoku");
  const run = await start(page, MEDIUM, UNASSISTED);
  const [one, other] = emptyCells(run.givens);
  if (one === undefined || other === undefined) throw new Error("Tablero sin casillas vacías");
  await cellInput(page, one).click();
  await page.keyboard.press(run.solution[one] as string);
  // Notas a lápiz con la tecla N; después deshacer quita la última.
  await cellInput(page, other).click();
  await page.keyboard.press("n");
  await page.keyboard.press("1");
  await page.keyboard.press("5");
  await page.keyboard.press("9");
  await expect(cellInput(page, other)).toHaveAccessibleName(
    new RegExp(`${copyPattern("T-2699", { notas: "1, 5, 9" }).source}$`),
  );
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cellInput(page, other)).toHaveAccessibleName(
    new RegExp(`${copyPattern("T-2699", { notas: "1, 5" }).source}$`),
  );
  // Las flechas mueven la selección dentro de la grilla.
  await cellInput(page, 40).click();
  await page.keyboard.press("ArrowRight");
  await expect(cellInput(page, 41)).toBeFocused();
  await expect(cellInput(page, 41)).toHaveAttribute("aria-selected", "true");

  await page.reload();
  await expect(game.getByText(t("T-2691", { dificultad: MEDIUM, modo: UNASSISTED }))).toBeVisible();
  await game.getByRole("button", { name: t("T-2692") }).click();
  await expect(cellInput(page, one)).toHaveAccessibleName(new RegExp(`: ${run.solution[one]}$`));
  await expect(cellInput(page, other)).toHaveAccessibleName(
    new RegExp(`${copyPattern("T-2699", { notas: "1, 5" }).source}$`),
  );
  expect(await runs()).toHaveLength(1);

  await game.getByRole("button", { name: t("T-2693") }).click();
  await game.getByRole("button", { name: tList("T-2695")[0] }).click();
  await expect(game.getByRole("button", { name: t("T-2687") })).toBeVisible();
  expect((await runs())[0]?.status).toBe("ABANDONED");
  const newcomer = await start(page, EASY, UNASSISTED);
  expect(newcomer.id).not.toBe(run.id);
  expect(await credits()).toHaveLength(0);
});

test("en móvil se juega con el teclado en pantalla y sin desbordar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const game = page.locator("#sudoku");
  await expectNoViolations(page);
  const run = await start(page, EASY, ASSISTED);
  const [one, other, third] = emptyCells(run.givens);
  if (one === undefined || other === undefined || third === undefined) {
    throw new Error("Tablero sin casillas vacías");
  }
  const keypad = game.getByRole("group", { name: t("T-2700") });
  await cellInput(page, one).click();
  await keypad.getByRole("button", { name: run.solution[one] as string, exact: true }).click();
  await expect(cellInput(page, one)).toHaveAccessibleName(new RegExp(`: ${run.solution[one]}$`));
  // Un error, una nota y una pista: los tres estados que llevan marca propia, para que axe los vea.
  await cellInput(page, other).click();
  const bad = String((Number(run.solution[other]) % 9) + 1);
  await keypad.getByRole("button", { name: bad, exact: true }).click();
  await cellInput(page, third).click();
  await keypad.getByRole("button", { name: tList("T-2701")[1] }).click();
  await keypad.getByRole("button", { name: "3", exact: true }).click();
  await keypad.getByRole("button", { name: "7", exact: true }).click();
  await expect(cellInput(page, third)).toHaveAccessibleName(
    new RegExp(`${copyPattern("T-2699", { notas: "3, 7" }).source}$`),
  );

  const side = await cellInput(page, 0).evaluate((node) => node.getBoundingClientRect().width);
  expect(side).toBeGreaterThanOrEqual(34);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await expectNoViolations(page);
  await page.screenshot({ path: "test-results/sudoku-movil-claro.png", fullPage: true });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoViolations(page);
  await page.screenshot({ path: "test-results/sudoku-movil-oscuro.png", fullPage: true });
});
