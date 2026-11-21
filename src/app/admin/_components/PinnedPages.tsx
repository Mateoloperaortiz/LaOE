"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { type RefObject, useEffect, useRef, useSyncExternalStore } from "react";
import {
  addRecent,
  FAVORITES_KEY,
  type PinnedPage,
  parsePinned,
  pinnableHref,
  RECENTS_KEY,
  resolvePageLabel,
  toggleFavorite,
} from "@/shared/admin-kit/pinned-pages";
import { tList } from "@/shared/copy/client";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { StarFilledIcon } from "@/shared/ui/icons/StarFilledIcon";
import { StarIcon } from "@/shared/ui/icons/StarIcon";

// Favoritos y Recientes de la Operación (ADR-167 regla 3): la estrella de la barra superior fija la
// pantalla que se mira, con sus filtros, y la barra lateral muestra lo fijado y las últimas visitas.
// Viven en el navegador: si no hay almacenamiento, no aparecen y nada más cambia.

const CHANGE = "oe-operacion-fijadas";
const ALWAYS_THERE = new Set(["/admin", "/admin/mesa"]);

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, list: PinnedPage[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
    window.dispatchEvent(new Event(CHANGE));
  } catch {
    // Sin almacenamiento no hay favoritos: la pantalla sigue igual.
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function useStored(key: string): PinnedPage[] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  return parsePinned(raw);
}

function usePreviousRouteTitle(pathname: string | null): RefObject<string | null> {
  const previousTitle = useRef<string | null>(null);
  const settledPath = useRef<string | null>(null);
  const settledTitle = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;
    if (settledPath.current !== null && settledPath.current !== pathname) {
      previousTitle.current = settledTitle.current;
    }
    settledPath.current = pathname;
    const syncTitle = () => {
      const current = document.title.trim();
      if (current && current !== previousTitle.current) {
        settledTitle.current = current;
      }
    };
    syncTitle();
    const head = document.head;
    if (!head || typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(syncTitle);
    observer.observe(head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);

  return previousTitle;
}

function currentPage(
  href = pinnableHref(window.location.pathname, window.location.search),
  previousTitle?: string | null,
): PinnedPage {
  // Next puede entregar la metadata después del contenido: el encabezado visible ya pertenece a la
  // pantalla actual, y el título del documento solo sirve si no quedó de la pantalla anterior.
  const label = resolvePageLabel({
    heading: document.querySelector("#admin-content h1")?.textContent,
    title: document.title,
    previousTitle,
    href,
  });
  return { href, label };
}

/** Anota la visita en Recientes cuando cambia la pantalla, con sus filtros vigentes. */
export function RecentTracker() {
  const pathname = usePathname();
  const previousTitle = usePreviousRouteTitle(pathname);
  useEffect(() => {
    if (!pathname || ALWAYS_THERE.has(pathname)) return;
    const timer = window.setTimeout(() => {
      write(
        RECENTS_KEY,
        addRecent(parsePinned(read(RECENTS_KEY)), currentPage(undefined, previousTitle.current)),
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [pathname, previousTitle]);
  return null;
}

/** La estrella de la barra superior: fija o suelta la pantalla actual, con sus filtros. */
export function FavoriteToggle() {
  const favorites = useStored(FAVORITES_KEY);
  const pathname = usePathname();
  const previousTitle = usePreviousRouteTitle(pathname);
  const search = useSearchParams();
  const [fijar, soltar] = tList("T-4898");
  if (!pathname || ALWAYS_THERE.has(pathname)) return null;
  const href = pinnableHref(pathname, search.toString());
  const pinned = favorites.some((item) => item.href === href);
  const label = pinned ? soltar : fijar;
  return (
    <button
      type="button"
      className="admin-favorite"
      aria-pressed={pinned}
      aria-label={label}
      title={label}
      onClick={() =>
        write(FAVORITES_KEY, toggleFavorite(favorites, currentPage(href, previousTitle.current)))
      }
    >
      {pinned ? <StarFilledIcon size={18} /> : <StarIcon size={18} />}
    </button>
  );
}

/** Las dos listas de la barra lateral; una lista vacía no se muestra. */
export function PinnedLists({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const favorites = useStored(FAVORITES_KEY);
  const pathname = usePathname();
  // Recientes no repite lo fijado ni la pantalla en la que ya se está.
  const recents = useStored(RECENTS_KEY).filter(
    (item) =>
      !favorites.some((favorite) => favorite.href === item.href) &&
      item.href.split("?")[0] !== pathname,
  );
  const [, , favoritosTitulo, recientesTitulo] = tList("T-4898");
  return (
    <>
      {[
        { title: favoritosTitulo, items: favorites, kind: "favoritos" },
        { title: recientesTitulo, items: recents, kind: "recientes" },
      ].map((list) =>
        list.items.length > 0 ? (
          <div key={list.kind} className="admin-pinned" data-lista={list.kind}>
            <p className="admin-nav-section">{list.title}</p>
            <ul className="admin-nav-items">
              {list.items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={() => onNavigate?.()}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </>
  );
}
