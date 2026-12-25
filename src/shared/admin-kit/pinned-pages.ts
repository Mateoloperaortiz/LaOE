// Favoritos y Recientes de la barra lateral (ADR-167): la lógica pura, para probarla sin navegador.
// Son una comodidad de cada persona en su navegador (`localStorage`), como recoger la barra: no
// viajan a la casa ni a otro equipo. Las vistas guardadas, que sí se comparten, van en la base.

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
  const normalizedTitle = title.trim();
  const normalizedPrevious = previousTitle?.trim();
  if (normalizedTitle && normalizedTitle !== normalizedPrevious) {
    const fromTitle = labelFromTitle(normalizedTitle);
    if (fromTitle) return fromTitle;
  }
  return href;
}

export function parsePinned(raw: string | null): PinnedPage[] {
  return parseStoredList<PinnedPage>(
    raw,
    ({ href, label }) =>
      typeof href === "string" && href.startsWith("/admin") && typeof label === "string",
  ).map(({ href, label }) => ({ href, label: label.trim() || href }));
}

/** Fija o suelta una pantalla. Fijar la pone primera; la lista no pasa de `MAX_FAVORITES`. */
export function toggleFavorite(list: PinnedPage[], page: PinnedPage): PinnedPage[] {
  if (list.some((item) => item.href === page.href)) {
    return list.filter((item) => item.href !== page.href);
  }
  return [page, ...list].slice(0, MAX_FAVORITES);
}

/** Suma una visita a los recientes: primera, sin repetir y sin pasar de `MAX_RECENTS`. */
export function addRecent(list: PinnedPage[], page: PinnedPage): PinnedPage[] {
  return [page, ...list.filter((item) => item.href !== page.href)].slice(0, MAX_RECENTS);
}
