import { type RefObject, useEffect } from "react";

/**
 * Cierra un menú desplegable al tocar afuera, y con Escape devolviéndole el foco a su botón. Con
 * `escapeNeedsFocus`, Escape solo lo cierra si el foco está adentro; con `closeOnFocusOut`, también se
 * cierra al enfocar algo afuera.
 */
export function useDismissibleMenu(
  menu: RefObject<HTMLDetailsElement | null>,
  { escapeNeedsFocus = false, closeOnFocusOut = false } = {},
) {
  useEffect(() => {
    function dismiss(event: Event) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) {
        menu.current?.removeAttribute("open");
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        menu.current?.open &&
        (!escapeNeedsFocus || menu.current.contains(document.activeElement))
      ) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    if (closeOnFocusOut) document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menu, escapeNeedsFocus, closeOnFocusOut]);
}
