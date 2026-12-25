"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// La pantalla del juez y la mesa de control ven la rotación nueva sin recargar a mano; solo
// refresca con la pestaña visible (ADR-089).

export function AutoRefresh({ intervalMs }: { intervalMs: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, intervalMs]);
  return null;
}
