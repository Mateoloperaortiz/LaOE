"use client";

import { useEffect, useState } from "react";

/** Los milisegundos que faltan para `target`, cada segundo. Corrige el reloj del navegador con la hora
 *  del servidor: un celular con la hora mal no cambia el tiempo. */
export function useCountdown(target: string, serverNow: string): number {
  const [offset] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(timer);
  }, [offset]);
  return new Date(target).getTime() - now;
}

/** «m:ss», nunca negativo. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
