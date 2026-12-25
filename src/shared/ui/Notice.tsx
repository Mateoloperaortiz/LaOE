import type { ReactNode } from "react";

// El resultado de una acción, junto a lo que se envió: `role="alert"` interrumpe al lector de pantalla
// y `<output>` espera su turno. Sin contenido no dibujan nada, así la página no repite la condición.

const ERROR = {
  text: "font-semibold text-oe-orange",
  small: "text-sm font-semibold text-oe-orange",
  box: "rounded-xl bg-oe-orange px-4 py-2 text-sm font-semibold text-oe-navy",
};

const DONE = {
  text: "block font-semibold text-titulo",
  small: "block text-sm font-semibold text-titulo",
  blue: "block font-semibold text-oe-blue",
  box: "block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-2 text-sm font-semibold text-oe-navy",
};

export function ErrorNotice({
  children,
  look = "text",
}: {
  children?: ReactNode;
  look?: keyof typeof ERROR;
}) {
  return children ? (
    <p role="alert" className={ERROR[look]}>
      {children}
    </p>
  ) : null;
}

export function DoneNotice({
  children,
  look = "text",
}: {
  children?: ReactNode;
  look?: keyof typeof DONE;
}) {
  return children ? <output className={DONE[look]}>{children}</output> : null;
}
