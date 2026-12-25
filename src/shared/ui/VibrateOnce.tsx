"use client";

import { useEffect } from "react";
import { readStored, writeStored } from "./browser-storage";

// Vibración corta de un momento de marca (ADR-160): una sola vez por momento, recordado en
// `localStorage` por su clave, y nunca con movimiento reducido. Es una comodidad: sin
// almacenamiento o sin `navigator.vibrate` (iOS no lo tiene) no pasa nada.

const PATTERN = [40, 60, 40];

export function VibrateOnce({ momentKey }: { momentKey: string }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const key = `momento:${momentKey}`;
    if (readStored(key) !== null || !writeStored(key, "1")) {
      return;
    }
    navigator.vibrate?.(PATTERN);
  }, [momentKey]);
  return null;
}
