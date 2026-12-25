import type { MobileRow, MobileScreen, MobileSection } from "../../../src/shared/mobile-screen";

export function tabletPageMetrics(width: number, fontScale: number) {
  const inset = width >= 720 ? 24 : 16;
  const inner = Math.max(0, width - inset * 2);
  const scale = Math.max(1, fontScale);
  const columns = inner >= 820 * scale;
  const sidebar = columns ? Math.min(300, Math.round(inner * 0.29)) : 0;
  return { inset, columns, sidebar, body: columns ? inner - sidebar - 32 : inner };
}

export function isTabletReadingPage(path: string) {
  const url = new URL(path, "https://casa.invalid");
  return (
    (url.pathname.startsWith("/app/normativa/") && url.searchParams.has("articulo")) ||
    url.pathname.startsWith("/app/cartelera/") ||
    url.pathname === "/autorizacion" ||
    url.pathname.startsWith("/f/")
  );
}

/** Las páginas con buscador de tarjetas, que pinta `TabletDirectory`. */
export const directoryRoutes = ["/app/personas", "/app/directorio-institucional", "/app/comites"];
export const rowsOf = (screen: MobileScreen, id: string) =>
  screen.sections.find((section) => section.id === id)?.rows ?? [];

const toolFields = new Set(["id", "title", "action", "href", "browser"]);
const linkFields = new Set(["id", "title", "detail", "meta", "href", "browser"]);

function usesOnlyFields(row: MobileRow, fields: Set<string>) {
  return Object.entries(row).every(([key, value]) => value == null || fields.has(key));
}

/** Solo mueve los controles que mandó el servidor; las filas más complejas se quedan en la lista. */
export function tabletTools(screen: MobileScreen, page: string): MobileSection[] {
  const sections = screen.sections.filter(
    (section) =>
      ["filters", "search", "navigate", "file"].includes(section.id) &&
      section.rows.length > 0 &&
      section.rows.length <= 20 &&
      section.rows.every((row) => (row.href || row.action) && usesOnlyFields(row, toolFields)) &&
      !(section.id === "search" && directoryRoutes.includes(page)),
  );
  return sections.length < screen.sections.length ? sections : [];
}

export function isTabletLinkCollection(section: MobileSection) {
  return (
    section.rows.length > 0 &&
    section.rows.every((row) => !!row.href && usesOnlyFields(row, linkFields))
  );
}

export function tabletLinkRows(rows: MobileRow[], width: number, fontScale: number) {
  const perRow = width >= 600 * Math.max(1, fontScale) ? 2 : 1;
  const result: MobileRow[][] = [];
  for (let i = 0; i < rows.length; i += perRow) result.push(rows.slice(i, i + perRow));
  return result;
}
