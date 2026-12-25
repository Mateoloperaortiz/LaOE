"use client";

import { useEffect, useState } from "react";
import { MoonIcon } from "@/shared/ui/icons/MoonIcon";
import { SunIcon } from "@/shared/ui/icons/SunIcon";
import { THEME_STORAGE_KEY } from "./theme";

type Theme = "light" | "dark";

type ThemeRoot = Pick<HTMLElement, "setAttribute" | "removeAttribute" | "offsetHeight">;

const CHANGING_ATTR = "data-theme-changing";

/**
 * Cambia el tema suspendiendo las transiciones del documento durante el recálculo de estilos,
 * para que ningún control pase 150 ms con colores a medio camino entre claro y oscuro.
 */
export function applyTheme(theme: Theme, root: ThemeRoot = document.documentElement): void {
  root.setAttribute(CHANGING_ATTR, "");
  try {
    root.setAttribute("data-theme", theme);
    void root.offsetHeight;
  } finally {
    root.removeAttribute(CHANGING_ATTR);
  }
}

function currentTheme(): Theme {
  const chosen = document.documentElement.getAttribute("data-theme");
  if (chosen === "dark" || chosen === "light") {
    return chosen;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

type Props = {
  /** Etiquetas accesibles: [cambiar a oscuro, cambiar a claro]. */
  labels: [string, string];
};

export function ThemeToggle({ labels }: Props) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(currentTheme());
    // Sin tema explícito, sigue a la preferencia del sistema si cambia.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setTheme(currentTheme());
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  function toggle() {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Sin almacenamiento: el tema dura mientras la página esté abierta.
    }
    setTheme(next);
  }

  const label = theme === "dark" ? labels[1] : labels[0];
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="inline-flex size-11 items-center justify-center rounded-full border-2 border-titulo text-titulo transition-colors hover:bg-fondo-suave"
    >
      {theme === "dark" ? <SunIcon size={20} /> : <MoonIcon size={20} />}
    </button>
  );
}
