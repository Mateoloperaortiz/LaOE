// Favoritos y Recientes (ADR-167): lógica pura, para probarla sin navegador. Viven en el
// `localStorage` de cada persona; las vistas guardadas, que sí se comparten, van en la base.

import { parseStoredList } from "@/shared/lib/stored-list";

export type PinnedPage = { href: string; label: string };

export const FAVORITES_KEY = "oe.operacion.favoritos";
export const RECENTS_KEY = "oe.operacion.recientes";
export const MAX_FAVORITES = 8;
export const MAX_RECENTS = 5;

/** Parámetros de una pantalla que dicen qué se está haciendo, no qué se mira: no entran a la dirección. */
const TRANSIENT = ["editar", "nuevo", "guardado", "error", "pagina", "accion"];

/** La dirección que se guarda: la ruta con sus filtros, sin el registro abierto ni la página. */
export function pinnableHref(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  for (const key of TRANSIENT) params.delete(key);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** El nombre de una pantalla a partir del título del documento: lo que va antes del primer « · ». */
export function labelFromTitle(title: string): string {
  return title.split(" · ")[0]?.trim() || title.trim();
}

/**
 * El nombre de la pantalla actual: prefiere el encabezado visible de la pantalla ya pintada; si no
 * hay encabezado, usa el título del documento solo si no quedó del recorrido anterior.
 */
export function resolvePageLabel({
  heading,
  title,
  previousTitle,
  href,
}: {
  heading?: string | null | undefined;
  title: string;
  previousTitle?: string | null | undefined;
  href: string;
}): string {
  const fromHeading = heading?.trim();
  if (fromHeading) return fromHeading;
  const currentTitle = title.trim();
  const isStale = currentTitle === previousTitle?.trim();
  return currentTitle && !isStale ? labelFromTitle(currentTitle) : href;
}

export function parsePinned(raw: string | null | undefined): PinnedPage[] {
  return parseStoredList<PinnedPage>(
    raw,
    ({ href, label }) =>
      typeof href === "string" && href.startsWith("/admin") && typeof label === "string",
  ).map(({ href, label }) => ({ href, label: label.trim() || href }));
}

export function toggleFavorite(list: PinnedPage[], page: PinnedPage): PinnedPage[] {
  if (list.some((item) => item.href === page.href)) {
    return list.filter((item) => item.href !== page.href);
  }
  return [page, ...list].slice(0, MAX_FAVORITES);
}

export function addRecent(list: PinnedPage[], page: PinnedPage): PinnedPage[] {
  return [page, ...list.filter((item) => item.href !== page.href)].slice(0, MAX_RECENTS);
}
