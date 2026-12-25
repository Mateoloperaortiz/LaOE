import type { KeyboardEvent } from "react";

/** Encierra el Tab en un `<dialog>`: del último control que calce con `selector` pasa al primero. */
export function trapFocus(event: KeyboardEvent<HTMLElement>, selector: string) {
  if (event.key !== "Tab") return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>(selector);
  const first = controls[0];
  const last = controls[controls.length - 1];
  const [edge, next] = event.shiftKey ? [first, last] : [last, first];
  if (document.activeElement !== edge) return;
  event.preventDefault();
  next?.focus();
}
