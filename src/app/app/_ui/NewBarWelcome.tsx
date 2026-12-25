"use client";

import { useEffect, useId, useState } from "react";
import { readStored, writeStored } from "@/shared/ui/browser-storage";

// La bienvenida a la barra nueva (ADR-160): un recordatorio al final de «Hoy», la primera vez que
// la persona ve la barra en este navegador, que dice dónde quedó cada cosa. No es modal: no tapa la
// barra que explica. Recordarla es una comodidad, no un dato: vive en `localStorage` y, sin
// almacenamiento, no se muestra (mejor nada que cada vez).

const SEEN_KEY = "oe.mi-oe.barra-nueva";

export function NewBarWelcome({
  title,
  text,
  button,
}: {
  title: string;
  text: string;
  button: string;
}) {
  const titleId = useId();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const seen = readStored(SEEN_KEY);
    setVisible(seen !== undefined && seen !== "vista");
  }, []);
  if (!visible) {
    return null;
  }
  return (
    <section
      aria-labelledby={titleId}
      className="mt-6 flex items-center gap-3 border-t border-borde pt-4"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id={titleId} className="titulo-seccion">
          {title}
        </h2>
        <p className="text-secundario text-tinta-secundaria">{text}</p>
      </div>
      <button
        type="button"
        className="boton-secundario shrink-0"
        onClick={() => {
          writeStored(SEEN_KEY, "vista");
          setVisible(false);
        }}
      >
        {button}
      </button>
    </section>
  );
}
