import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tag } from "@/modules/people/schema";
import type { PinnedPage } from "@/shared/admin-kit/pinned-pages";
import { t, tList } from "@/shared/copy";
import { seedTag } from "../factories";
import { expectNoViolations } from "./axe";
import { test } from "./fixtures";

// Patrones de escritorio de la Operación (ADR-167): el mapa de atajos y G con la letra del espacio,
// «Crear» y sus acciones en ⌘K, la estrella de Favoritos, las columnas y las fichas de la tabla, la
// edición en línea y la hoja de impresión.

test.use({ storageState: "tests/e2e/.auth/admin.json" });

const [mapTitle] = tList("T-4895");
const [pin, unpin, favorites] = tList("T-4898");
const [tags, tagLabel] = tList("T-422");
const [tagName, tagColor] = tList("T-465");
const [columns, apply] = tList("T-4905");
const [edit, save] = tList("T-4903");

test("? abre el mapa de atajos y G con P lleva a Personas", async ({ page }) => {
  await page.goto("/admin/mesa");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.locator("body").press("?");
  const map = page.getByRole("dialog", { name: mapTitle, exact: true });
  await expect(map).toBeVisible();
  await expectNoViolations(page);
  await page.keyboard.press("Escape");
  await expect(map).toBeHidden();
  await page.keyboard.press("g");
  await page.keyboard.press("p");
  await expect(page).toHaveURL(/\/admin\/personas/);
});

test("«Crear» abre el alta de una etiqueta y ⌘K ofrece la misma acción", async ({ page }) => {
  await page.goto("/admin/mesa");
  await page.locator(".admin-create > summary").click();
  await page
    .locator(".admin-create-menu")
    .getByRole("link", { name: tagLabel, exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin\/etiquetas\?nuevo=1/);
  const editor = page.getByRole("dialog");
  await editor.getByRole("button", { name: t("T-291"), exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/etiquetas$/);
  await expect(editor).toBeHidden();

  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: t("T-299"), exact: true });
  await expect(palette).toBeVisible();
  await palette.getByRole("searchbox", { name: t("T-264"), exact: true }).fill("crear: etiq");
  const action = palette.getByRole("link", {
    name: new RegExp(t("T-4899", { cosa: tagLabel })),
  });
  await expect(action).toBeVisible();
  await expect(action).toHaveAttribute("href", "/admin/etiquetas?nuevo=1");
});

test("la estrella fija la pantalla en Favoritos y la quita", async ({ page }) => {
  await page.goto("/admin/etiquetas");
  await page.getByRole("button", { name: pin, exact: true }).click();
  const list = page.locator(".admin-sidebar [data-lista='favoritos']");
  await expect(list.getByText(favorites, { exact: true })).toBeVisible();
  await expect(list.getByRole("link", { name: tags, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: unpin, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: unpin, exact: true }).click();
  await expect(list).toBeHidden();
});

test("Favoritos y Recientes conservan el nombre cuando el título del documento llega tarde", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (location.pathname === "/admin/etiquetas") {
      // Reproduce la llegada del encabezado antes que la metadata de Next.
      Object.defineProperty(document, "title", { get: () => "" });
    }
  });
  await page.goto("/admin/etiquetas");
  const heading = page.getByRole("heading", { level: 1, name: tags });
  await expect(heading).toHaveText(/\S/);
  const name = await heading.innerText();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("oe.operacion.recientes")))
    .toContain("/admin/etiquetas");
  await page.getByRole("button", { name: pin, exact: true }).click();
  const pinned = page.locator(".admin-sidebar [data-lista='favoritos'] a[href='/admin/etiquetas']");
  await expect.soft(pinned).toHaveAccessibleName(name);
  await page.getByRole("button", { name: unpin, exact: true }).click();
  await page.goto("/admin/mesa");
  const recent = page.locator(".admin-sidebar [data-lista='recientes'] a[href='/admin/etiquetas']");
  await expect(recent).toHaveAccessibleName(name);
  await expectNoViolations(page);
});

test("Recientes no guarda la pantalla nueva con el nombre de la pantalla anterior si el título tarda", async ({
  page,
}) => {
  await page.goto("/admin/personas");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\S/);
  const previousTitle = await page.title();
  // Congela document.title en el nombre de la pantalla anterior para simular metadata tardía.
  await page.evaluate((frozen) => {
    Object.defineProperty(document, "title", {
      configurable: true,
      get: () => frozen,
      set: () => {},
    });
  }, previousTitle);
  await page.locator(".admin-sidebar").getByRole("link", { name: tags, exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/etiquetas$/);
  const heading = page.getByRole("heading", { level: 1, name: tags });
  await expect(heading).toBeVisible();
  const name = await heading.innerText();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("oe.operacion.recientes")))
    .toContain("/admin/etiquetas");
  const stored: PinnedPage[] = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("oe.operacion.recientes") ?? "[]"),
  );
  const entry = stored.find((item) => item.href === "/admin/etiquetas");
  expect(entry).toEqual({ href: "/admin/etiquetas", label: name });
});

test("las columnas elegidas viajan en la dirección y la búsqueda es una ficha", async ({
  page,
}) => {
  await seedTag("e2e-Escritorio columnas");
  await page.goto("/admin/etiquetas?q=e2e-Escritorio");
  const table = page.locator(".admin-resource-table");
  await expect(table.getByRole("columnheader", { name: tagColor, exact: true })).toBeVisible();
  await page.locator(".admin-columns > summary").click();
  await page.getByRole("checkbox", { name: tagColor, exact: true }).uncheck();
  await page.getByRole("button", { name: apply, exact: true }).click();
  await expect(page).toHaveURL(/columnas=name/);
  await expect(table.getByRole("columnheader", { name: tagColor, exact: true })).toHaveCount(0);
  await expect(table.getByRole("columnheader", { name: tagName, exact: true })).toBeVisible();

  const chip = page.getByRole("link", { name: /^Quitar filtro: Búsqueda/ });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page).not.toHaveURL(/q=/);
  // Quitar la búsqueda conserva las columnas elegidas.
  await expect(page).toHaveURL(/columnas=name/);
  await expect(page.locator(".admin-columns > summary")).toHaveText(columns);
});

test("una etiqueta se renombra en la celda, con Enter, y queda guardada", async ({ page }) => {
  const id = await seedTag("e2e-Escritorio celda");
  await page.goto("/admin/etiquetas?q=e2e-Escritorio celda");
  const table = page.locator(".admin-resource-table");
  const row = page.locator("tr[data-row]").filter({ hasText: "e2e-Escritorio celda" });
  await row.hover();
  await row.getByRole("button", { name: `${edit}: ${tagName}` }).click();
  // En edición la celda ya no muestra el texto: el campo se busca en la tabla.
  const field = table.getByRole("textbox", { name: tagName, exact: true });
  await expect(field).toBeFocused();
  await field.fill("e2e-Escritorio celda nueva");
  await field.press("Enter");
  await expect(table.getByRole("button", { name: save, exact: true })).toBeHidden();
  await expect(table.getByRole("button", { name: `${edit}: ${tagName}` })).toBeFocused();
  await expect
    .poll(async () => {
      const [row] = await getDb().select({ name: tag.name }).from(tag).where(eq(tag.id, id));
      return row?.name;
    })
    .toBe("e2e-Escritorio celda nueva");
  await page.reload();
  await expect(
    page.locator("tr[data-row]").filter({ hasText: "e2e-Escritorio celda nueva" }),
  ).toBeVisible();
});

test("la hoja de impresión deja el contenido sin el marco de la Operación", async ({ page }) => {
  await page.goto("/admin/etiquetas");
  await expect(page.locator(".admin-sidebar")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".admin-sidebar")).toBeHidden();
  await expect(page.locator(".admin-topbar")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
