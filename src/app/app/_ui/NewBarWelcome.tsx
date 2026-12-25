"use client";

import { useEffect, useId, useState } from "react";
import { readStored, writeStored } from "@/shared/ui/browser-storage";

// Sale la primera vez en este navegador y no es modal: no tapa la barra que explica (ADR-160).
// Haberla visto vive en `localStorage`; sin almacenamiento no se muestra, mejor nada que cada vez.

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
