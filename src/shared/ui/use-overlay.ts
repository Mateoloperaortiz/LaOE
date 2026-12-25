"use client";

import { useRouter } from "next/navigation";
import { type RefObject, useCallback, useEffect, useSyncExternalStore, useTransition } from "react";

// Piezas comunes de los paneles y la hoja inferior. La URL es la fuente de verdad: abrir es
// llegar a una dirección con el registro o la hoja, y cerrar es volver a `closeHref`.

const WIDE = "(min-width: 80rem)";

function subscribeWide(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Desde 1280 px el detalle va junto a la lista (ADR-159). El servidor supone escritorio. */
export function useWideLayout(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

/** Cerrar es volver a `closeHref` sin mover la página; no cierra mientras algo adentro está ocupado. */
export function useCloseTo(closeHref: string, root: RefObject<HTMLElement | null>) {
  const router = useRouter();
  const [closing, startTransition] = useTransition();
  const close = useCallback(() => {
    if (root.current?.querySelector('[aria-busy="true"]')) return;
    startTransition(() => router.replace(closeHref, { scroll: false }));
  }, [closeHref, root, router]);
  return { close, closing };
}

/**
 * Al abrir, el foco va al título. Al cerrar vuelve a lo que lo tenía antes, si sigue en la página, y si
 * no, al título de la pantalla.
 */
export function useFocusOnOpen(heading: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    heading.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (opener?.isConnected && opener !== document.body) {
          opener.focus({ preventScroll: true });
          return;
        }
        const title = document.querySelector<HTMLElement>("main h1");
        title?.setAttribute("tabindex", "-1");
        title?.focus({ preventScroll: true });
      });
    };
  }, [heading, active]);
}

/** Abre el `<dialog>` como modal y bloquea el desplazamiento de la página; devuelve cómo cerrarlo. */
function openModal(dialog: HTMLDialogElement): () => void {
  const previousOverflow = document.body.style.overflow;
  if (!dialog.open) dialog.showModal();
  document.body.style.overflow = "hidden";
  return () => {
    dialog.close();
    document.body.style.overflow = previousOverflow;
  };
}

/** Un `<dialog>` abierto como modal mientras el componente vive. */
export function useModalDialog(dialog: RefObject<HTMLDialogElement | null>, active = true) {
  useEffect(() => {
    if (active && dialog.current) return openModal(dialog.current);
  }, [dialog, active]);
}

function findLink(href: string) {
  return [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].find(
    (link) => link.getAttribute("href") === href,
  );
}

/**
 * El diálogo de un panel. Al abrir, el foco va al título; al cerrar vuelve a lo que lo tenía antes, al
 * enlace con la misma dirección si la lista se volvió a dibujar o, si no hay ninguno, al título de la
 * pantalla. Quién tenía el foco se anota antes de abrir, porque `showModal()` lo mueve adentro.
 */
export function useModalPanel(
  dialog: RefObject<HTMLDialogElement | null>,
  heading: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!dialog.current) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const openerHref = opener?.closest("a")?.getAttribute("href");
    const closeModal = openModal(dialog.current);
    heading.current?.focus({ preventScroll: true });
    return () => {
      closeModal();
      requestAnimationFrame(() => {
        const target =
          opener?.isConnected && opener !== document.body
            ? opener
            : openerHref && findLink(openerHref);
        if (target) {
          target.focus({ preventScroll: true });
          return;
        }
        const pageTitle = document.querySelector<HTMLElement>("main h1");
        pageTitle?.setAttribute("tabindex", "-1");
        pageTitle?.focus({ preventScroll: true });
      });
    };
  }, [dialog, heading]);
}
