import { mkdir } from "node:fs/promises";
import { expect } from "@playwright/test";
import { t, tList } from "@/shared/copy";
import { buttonClass } from "@/shared/ui/Button";
import { chipClass } from "@/shared/ui/Chip";
import { seedCommittee } from "../factories";
import { copyPattern } from "../helpers/copy";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";
import { switchTheme } from "./theme";

test.use({ storageState: "tests/e2e/.auth/member.json" });

test("busca sin tildes, conserva los comités propios y permite recuperar la lista", async ({
  page,
}) => {
  await seedCommittee("e2e-agora", "Ágora de prueba", { publicationStatus: "DRAFT" });
  await page.goto("/app/comites");
  const own = page.getByRole("region", { name: t("T-375"), exact: true });
  const others = page.getByRole("region", { name: t("T-382"), exact: true });
  const ownLinks = await own.getByRole("link").allTextContents();
  expect(ownLinks.length).toBeGreaterThan(0);
  const search = page.getByRole("searchbox", { name: t("T-2597") });
  await search.fill("AGORA");
  await expect(others.getByRole("link")).toHaveCount(1);
  const match = others.getByRole("link", {
    name: t("T-2596", { comité: "Ágora de prueba" }),
    exact: true,
  });
  await expect(match).toBeVisible();
  await expect(match).toContainText(t("T-310"));
  expect(await own.getByRole("link").allTextContents()).toEqual(ownLinks);
  await search.fill("e2e-agora");
  await expect(match).toBeVisible();
  await search.fill("no-existe-este-comite");
  await expect(others.getByRole("link")).toHaveCount(0);
  await expect(others.getByText(copyPattern("T-1550"))).toBeVisible();
  await page.getByRole("button", { name: t("T-1474"), exact: true }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(match).toBeVisible();
  await match.click();
  await expect(page).toHaveURL(/\/app\/comites\/e2e-agora$/);
  await expect(page.getByRole("heading", { name: "Ágora de prueba", level: 1 })).toBeVisible();
});

test("directorio legible en escritorio, móvil y ambos temas", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/comites");
  await page.evaluate(() => document.fonts.ready);
  const requestButton = page.getByRole("button", { name: tList("T-5154")[4], exact: true });
  const screenshotDir = process.env.COMMITTEES_REVIEW_DIR;
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  for (const [width, theme, name] of [
    [1440, "light", "desktop"],
    [390, "light", "mobile"],
    [1440, "dark", "desktop-dark"],
    [390, "dark", "mobile-dark"],
    [1979, "light", "user-1979"],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await switchTheme(page, theme);
    await page.evaluate(() => window.scrollTo(0, 0));
    const transitionState = await requestButton.evaluate((button) => {
      const style = getComputedStyle(button);
      const running = button
        .getAnimations()
        .some(
          (animation) =>
            animation instanceof CSSTransition &&
            ["color", "background-color"].includes(animation.transitionProperty),
        );
      return {
        running,
        property: style.transitionProperty,
        durationMs: Number.parseFloat(style.transitionDuration) * 1000,
      };
    });
    expect(transitionState.running).toBe(false);
    expect(transitionState.property).toContain("background-color");
    expect(transitionState.durationMs).toBeGreaterThan(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("T-309"));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await expectNoViolations(page);
    if (screenshotDir) {
      await page.screenshot({
        path: `${screenshotDir}/${name}.png`,
        fullPage: true,
        animations: "disabled",
      });
      if (name === "desktop")
        await page.screenshot({ path: `${screenshotDir}/preview.png`, animations: "disabled" });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expectNoViolations(page);
});

test("cambiar de tema suspende transiciones en botones, Chip y Choice y las devuelve después", async ({
  page,
}) => {
  await page.goto("/app/comites");
  await page.evaluate(() => document.fonts.ready);
  // Los controles se arman con las clases de los componentes. El lanzador corre con la condición
  // `react-server`, donde `react-dom/server` no se puede importar para pintarlos desde el spec. La
  // pista del interruptor lleva las clases de color y transición de `Switch` (Choice.tsx).
  const sampleHtml = `
    <div id="e2e-theme-controls" class="mt-6 flex flex-wrap items-center gap-3">
      <button type="button" id="e2e-theme-button" class="${buttonClass()}">Acción principal</button>
      <button type="button" aria-pressed="true" id="e2e-theme-chip-selected" class="${chipClass({ selected: true })}">Todo</button>
      <button type="button" aria-pressed="false" id="e2e-theme-chip-idle" class="${chipClass()}">Comités</button>
      <span aria-hidden="true" id="e2e-theme-switch-track" class="inline-flex h-6 w-11 rounded-full bg-tinta-secundaria transition-colors"></span>
    </div>`;
  await page.evaluate((html) => {
    const main = document.querySelector("#member-content");
    if (!main) throw new Error("falta #member-content");
    main.insertAdjacentHTML("beforeend", html);
    const probes: [string, Element | null][] = [
      ["button", main.querySelector("#e2e-theme-button")],
      ["chip-selected", main.querySelector("#e2e-theme-chip-selected")],
      ["chip-idle", main.querySelector("#e2e-theme-chip-idle")],
      ["choice", main.querySelector("#e2e-theme-switch-track")],
    ];
    for (const [name, el] of probes) {
      if (!el) throw new Error(`falta el elemento ${name}`);
      el.setAttribute("data-theme-probe", name);
    }
  }, sampleHtml);

  const readProbes = () =>
    page.evaluate(() => {
      const names = ["button", "chip-selected", "chip-idle", "choice"] as const;
      return Object.fromEntries(
        names.map((name) => {
          const el = document.querySelector(`[data-theme-probe="${name}"]`);
          if (!el) throw new Error(`falta sonda ${name}`);
          const style = getComputedStyle(el);
          const running = el
            .getAnimations()
            .filter(
              (animation) =>
                animation instanceof CSSTransition &&
                ["color", "background-color"].includes(animation.transitionProperty),
            ).length;
          return [
            name,
            {
              backgroundColor: style.backgroundColor,
              property: style.transitionProperty,
              durationMs: Number.parseFloat(style.transitionDuration) * 1000,
              running,
            },
          ];
        }),
      );
    });

  await switchTheme(page, "light");
  const light = await readProbes();
  for (const probe of Object.values(light)) {
    expect(probe.property).toContain("background-color");
    expect(probe.durationMs).toBeGreaterThan(0);
    expect(probe.running).toBe(0);
  }

  await page.evaluate(() => {
    const events: string[] = [];
    (window as unknown as { __themeTransitionEvents?: string[] }).__themeTransitionEvents = events;
    for (const el of document.querySelectorAll("[data-theme-probe]")) {
      el.addEventListener("transitionrun", (event) => {
        events.push(
          `${el.getAttribute("data-theme-probe")}:${(event as TransitionEvent).propertyName}`,
        );
      });
    }
  });

  await switchTheme(page, "dark");
  const dark = await readProbes();
  const darkEvents = await page.evaluate(
    () =>
      (window as unknown as { __themeTransitionEvents?: string[] }).__themeTransitionEvents ?? [],
  );
  expect(darkEvents).toEqual([]);
  for (const [name, probe] of Object.entries(dark)) {
    expect(probe.running).toBe(0);
    expect(probe.property).toContain("background-color");
    expect(probe.durationMs).toBeGreaterThan(0);
    expect(probe.backgroundColor).not.toBe(light[name]?.backgroundColor);
  }
  await expectNoViolations(page);

  await switchTheme(page, "light");
  const restored = await readProbes();
  const allEvents = await page.evaluate(
    () =>
      (window as unknown as { __themeTransitionEvents?: string[] }).__themeTransitionEvents ?? [],
  );
  expect(allEvents).toEqual([]);
  for (const [name, probe] of Object.entries(restored)) {
    expect(probe.running).toBe(0);
    expect(probe.property).toContain("background-color");
    expect(probe.durationMs).toBeGreaterThan(0);
    expect(probe.backgroundColor).toBe(light[name]?.backgroundColor);
  }
  await expectNoViolations(page);
});

test("nombres extensos y presentaciones largas conservan la acción y el contenido accesible", async ({
  page,
}) => {
  const name = "Comité sintético de Diseño, Ciencias y Comunicación Interdisciplinaria";
  await seedCommittee("e2e-contenido-extenso", name, {
    publicationStatus: "DRAFT",
    logoKey: "conexion",
    presentation:
      "Presentación sintética para comprobar cómo se muestran los textos extensos en el directorio. Incluye varias oraciones y palabras de diferente longitud. La ficha completa conserva todo el contenido, mientras la tarjeta muestra solamente un resumen para facilitar la exploración.",
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/comites");
  await page.getByRole("searchbox").fill("e2e-contenido-extenso");
  const card = page.getByRole("link", { name: t("T-2596", { comité: name }), exact: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(card).toBeVisible();
    await expect(card.getByRole("heading")).toHaveText(name);
    await expect(card.getByText(t("T-2595"), { exact: true })).toBeVisible();
    const bounds = await card.boundingBox();
    expect(bounds).not.toBeNull();
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(width);
    await expectNoViolations(page);
    if (process.env.COMMITTEES_REVIEW_DIR)
      await page.screenshot({
        path: `${process.env.COMMITTEES_REVIEW_DIR}/long-content-${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
  }
});
