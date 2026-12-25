import assert from "node:assert/strict";
import test from "node:test";
import { isTabletWindow, showsContextPane } from "../src/tabletLayout.ts";

test("en una tableta la ventana usa el diseño amplio cuando hay ancho y alto suficientes", () => {
  assert.equal(isTabletWindow(720, 500, true), true);
  assert.equal(isTabletWindow(719, 1032, true), false);
  assert.equal(isTabletWindow(1376, 499, true), false);
  assert.equal(isTabletWindow(1376, 1032, true), true);
  assert.equal(isTabletWindow(1032, 1376, true), true);
  assert.equal(isTabletWindow(844, 390, true), false);
});

test("un teléfono conserva la interfaz móvil aunque rote o tenga una ventana de tamaño de tableta", () => {
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [720, 500],
    [1376, 1032],
  ]) {
    assert.equal(isTabletWindow(width, height, false), false);
  }
});

test("la ficha ocupa todo el espacio si baja el ancho o aumenta el tamaño de letra", () => {
  const inPane = (width, fontScale) =>
    showsContextPane("/app/asistencia", "/app/carnet", width, fontScale);
  assert.equal(inPane(1080, 1.35), true);
  assert.equal(inPane(1079, 1), false);
  assert.equal(inPane(1376, 1.36), false);
});

test("el carnet, el pronóstico y el registro solo se dividen desde su pestaña de origen", () => {
  const inPane = (root, path) => showsContextPane(root, path, 1376, 1);
  assert.equal(inPane("/app/asistencia", "/app/carnet?guardado=carnet"), true);
  assert.equal(inPane("/app", "/app/pronosticos?listo=1"), true);
  assert.equal(inPane("/app", "/a/tallerpil1?c=123456"), true);
  assert.equal(inPane("/app", "/app/carnet"), false);
  assert.equal(inPane("/app/agenda", "/a/tallerpil1"), false);
  assert.equal(inPane("/app", "/app/pronosticos-club"), false);
  assert.equal(inPane("/app/yo", "/app/ajustes"), false);
});

test("el panel de lectura responde al área de la página y al tamaño del texto", async () => {
  const { tabletPageMetrics, isTabletReadingPage } = await import("../src/tabletPageLayout.ts");
  const large = tabletPageMetrics(1152, 1);
  assert.equal(large.columns, true);
  assert.equal(large.body + large.sidebar + 32 + 2 * large.inset, 1152);
  assert.equal(tabletPageMetrics(760, 1).columns, false);
  assert.equal(tabletPageMetrics(1152, 1.5).columns, false);
  assert.equal(isTabletReadingPage("/app/normativa/doc?articulo=movimientos"), true);
  assert.equal(isTabletReadingPage("/app/normativa/doc"), false);
});

test("las herramientas de sección y las filas conservan las acciones, el orden y los estados con datos", async () => {
  const { tabletTools, tabletLinkRows, isTabletLinkCollection } = await import(
    "../src/tabletPageLayout.ts"
  );
  const link = (id) => ({ id, title: id, href: "/app/" + id });
  const filters = { id: "filters", rows: [link("todo")] };
  const messages = { id: "messages", rows: [link("a"), link("b"), link("c")] };
  assert.deepEqual(tabletTools({ sections: [filters, messages] }, "/app/avisos"), [filters]);
  assert.deepEqual(tabletTools({ sections: [filters] }, "/app/avisos"), []);
  assert.deepEqual(
    tabletLinkRows(messages.rows, 800, 1).map((group) => group.map((row) => row.id)),
    [["a", "b"], ["c"]],
  );
  assert.deepEqual(tabletLinkRows(messages.rows, 800, 2).flat(), messages.rows);
  assert.equal(isTabletLinkCollection(messages), true);
  for (const extra of [
    { loanReminder: {} },
    { qr: "qr" },
    { action: { id: "save" } },
    { markdown: "texto" },
    { progress: { value: 1, max: 2 } },
  ]) {
    const rich = { id: "search", rows: [{ ...link("detalle"), ...extra }] };
    assert.equal(isTabletLinkCollection(rich), false);
    if (!extra.action) assert.deepEqual(tabletTools({ sections: [rich, messages] }, "/app"), []);
  }
});
