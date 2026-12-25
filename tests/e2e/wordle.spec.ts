import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { pointEntry, wordleGame } from "@/modules/participation/schema";
import { t } from "@/shared/copy";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { waitForHydration } from "./hydration";
import { memberPerson } from "./identities";
import { expectNoOverflow } from "./overflow";
import { exportedOwnData } from "./own-data";

test.use({ storageState: "tests/e2e/.auth/member.json" });

async function savedGame() {
  const [game] = await getDb()
    .select()
    .from(wordleGame)
    .where(eq(wordleGame.personId, (await memberPerson()).id));
  if (!game) throw new Error("Falta la partida sintética del Wordle");
  return game;
}

test("inicia sin filtrar la respuesta, rechaza palabras ausentes y acredita una sola victoria", async ({
  page,
}) => {
  await page.goto("/app/juegos/wordle");
  const game = page.locator("#wordle");
  let started = "";
  await page.route(
    "**/app/juegos/wordle",
    async (route) => {
      const response = await route.fetch();
      started = await response.text();
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await game.getByRole("button", { name: t("T-1232") }).click();
  const word = game.getByRole("textbox", { name: t("T-1236") });
  await expect(word).toBeVisible();
  const saved = await savedGame();
  // La partida llega al navegador por la acción que la empieza y, al recargar, con la página.
  const reloaded = (await (await page.reload())?.text()) ?? "";
  // Como palabra suelta: «TURBO» es una respuesta posible y el HTML de Next trae «TURBOPACK».
  const answer = new RegExp(`(?<!\\p{L})${saved.answer}(?!\\p{L})`, "u");
  for (const received of [started, reloaded]) {
    expect(received).toContain(saved.id);
    expect(received).not.toMatch(answer);
  }
  const exported = await exportedOwnData(page);
  expect(
    exported.wordleGames.find((item: { id: string }) => item.id === saved.id),
  ).not.toHaveProperty("answer");
  await waitForHydration(page, "#wordle input");
  await word.fill("ZZZZZ");
  await game.getByRole("button", { name: t("T-1237") }).click();
  await expect(game.getByRole("status")).toContainText(t("T-1244"));
  await expect(word).toBeFocused();
  await word.fill(saved.answer.toLowerCase());
  await word.press("Enter");
  await expect(game.getByRole("status")).toContainText(
    copyPattern("T-1245", { premio: t("T-3479", { n: 6 }) }),
  );
  await expect(game.getByText(t("T-1247", { palabra: saved.answer }))).toBeVisible();
  // La victoria suma para gamer, sin aparecer entre los movimientos de GH.
  await page.goto("/app/gh-points");
  await expect(page.getByText(t("T-1261", { fecha: saved.day, intento: 1 }))).toHaveCount(0);
  await page.goto("/app/juegos");
  await expect(page.getByText(t("T-3409", { n: 1 }))).toBeVisible();
  await expect(page.getByText(t("T-3466"))).toBeVisible();
  await page.goto("/app/juegos/wordle");
  await expect(game.getByRole("status")).toContainText(
    copyPattern("T-1245", { premio: t("T-3479", { n: 6 }) }),
  );
  await expect(game.getByRole("button", { name: t("T-1232") })).toHaveCount(0);
  const credits = await getDb()
    .select()
    .from(pointEntry)
    .where(eq(pointEntry.wordleGameId, saved.id));
  expect(credits).toHaveLength(1);
  expect(credits[0]?.points).toBe(6);
  await expectNoViolations(page);
  await page.screenshot({ path: "test-results/wordle-desktop.png", fullPage: true });
});

test("retoma los intentos en otra pestaña y funciona en móvil con teclado táctil y Ñ", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/juegos/wordle");
  const panel = page.locator("#wordle");
  await panel.getByRole("button", { name: t("T-1232") }).click();
  await expect(panel.getByRole("textbox")).toBeVisible();
  const saved = await savedGame();
  const wrong = saved.answer === "NIÑAS" ? "NIÑOS" : "NIÑAS";
  const keyboard = panel.getByRole("group", { name: t("T-1259") });
  for (const letter of wrong)
    await keyboard.getByRole("button", { name: letter, exact: true }).click();
  await panel.getByRole("button", { name: t("T-1237") }).click();
  await expect(panel.getByRole("status")).toContainText(
    t("T-1264", { premio: t("T-3479", { n: 5 }) }),
  );
  await expect(panel.getByRole("textbox")).toBeFocused();
  await page.keyboard.type(saved.answer === "AREPA" ? "TIGRE" : "AREPA");
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("status")).toContainText(
    t("T-1264", { premio: t("T-3479", { n: 4 }) }),
  );
  const second = await context.newPage();
  await second.goto("/app/juegos/wordle");
  await expect(second.locator("#wordle").getByRole("status")).toContainText(
    t("T-1264", { premio: t("T-3479", { n: 4 }) }),
  );
  await expect(second.locator("#wordle").getByRole("listitem").first()).toContainText("Ñ");
  await second.close();
  await expectNoOverflow(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expectNoViolations(page);
  await page.screenshot({ path: "test-results/wordle-mobile.png", fullPage: true });
});

test("recupera una victoria cuya respuesta de red se perdió sin duplicar el premio", async ({
  page,
}) => {
  await page.goto("/app/juegos/wordle");
  const panel = page.locator("#wordle");
  await panel.getByRole("button", { name: t("T-1232") }).click();
  await expect(panel.getByRole("textbox")).toBeFocused();
  const saved = await savedGame();
  let dropped = false;
  await page.route("**/app/juegos/wordle", async (route) => {
    if (!dropped && route.request().method() === "POST") {
      dropped = true;
      await route.fetch(); // El servidor confirma la transacción, pero el navegador pierde la respuesta.
      await route.abort("failed");
    } else {
      await route.continue();
    }
  });
  await page.keyboard.type(saved.answer);
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("status")).toContainText(t("T-1254"));
  await panel.getByRole("button", { name: t("T-1268") }).click();
  await expect(panel.getByRole("status")).toContainText(
    copyPattern("T-1245", { premio: t("T-3479", { n: 6 }) }),
  );
  const credits = await getDb()
    .select()
    .from(pointEntry)
    .where(eq(pointEntry.wordleGameId, saved.id));
  expect(credits).toHaveLength(1);
});

test("el resumen de GH Points lleva a la biblioteca y al Wordle del día", async ({ page }) => {
  // El tablero vive en la biblioteca (ADR-075): el resumen solo lleva los dos caminos de ida.
  await page.goto("/app/gh-points");
  await expect(page.locator("#wordle")).toHaveCount(0);
  await expect(page.getByRole("link", { name: t("T-2625") })).toBeVisible();
  await page.getByRole("link", { name: t("T-1257") }).click();
  await expect(page).toHaveURL(/\/app\/juegos\/wordle$/);
  await expect(page.locator("#wordle")).toBeVisible();
  await expect(page.getByRole("button", { name: t("T-1232") })).toBeVisible();
});
