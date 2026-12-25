"use client";

import { useEffect, useRef } from "react";

/**
 * Al volver con error, el foco va al primer campo inválido a la vista o, si no hay, al aviso, que lleva
 * `tabIndex={-1}`. `error` es un objeto nuevo por respuesta: así un segundo fallo vuelve a enfocar.
 */
export function useErrorFocus(error: object | null) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!error || !form.current) return;
    const invalid = form.current.querySelectorAll<HTMLElement>(
      '[aria-invalid="true"]:not(:disabled)',
    );
    const target =
      [...invalid].find((field) => field.getClientRects().length > 0) ??
      form.current.querySelector<HTMLElement>('[role="alert"]');
    target?.focus();
  }, [error]);
  return form;
}
