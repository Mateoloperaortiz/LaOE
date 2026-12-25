"use client";

import { useEffect, useState } from "react";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { readStored, writeStored } from "@/shared/ui/browser-storage";

const KEY = "oe-aviso-notificaciones";

type Props = {
  title: string;
  text: string;
  button: string;
  dismiss: string;
  href: string;
};

// Aviso del inicio de Mi OE para quien no tiene ningún dispositivo con notificaciones (ADR-038).
// Cerrarlo lo oculta solo en este dispositivo; sin almacenamiento, vuelve la próxima vez.
export function InstallBanner({ title, text, button, dismiss, href }: Props) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(readStored(KEY) !== "1");
  }, []);
  if (!visible) {
    return null;
  }
  return (
    <section
      aria-label={title}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-5 text-tinta"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-display-md">{title}</h2>
        <p className="max-w-prose text-sm text-tinta-secundaria">{text}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={href} className="boton-primario text-sm">
          {button}
        </Link>
        <button
          type="button"
          className="min-h-11 px-2 text-sm font-semibold underline"
          onClick={() => {
            writeStored(KEY, "1");
            setVisible(false);
          }}
        >
          {dismiss}
        </button>
      </div>
    </section>
  );
}
