import type { ReactNode } from "react";

// Superficie de la capa funcional (ADR-163), sin grano, que es solo de la marca. `flota` va sobre
// el fondo; `plana`, dentro de otra superficie, y nunca lleva sombra.

type Tag = "div" | "section" | "article" | "aside";
type Variant = "flota" | "plana";

const VARIANT: Record<Variant, string> = {
  flota: "border border-superficie-borde sombra-flota",
  plana: "border border-linea-tenue",
};

export function Surface({
  as: Element = "div",
  variant = "flota",
  children,
  className = "",
}: {
  as?: Tag;
  variant?: Variant;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Element
      className={`rounded-tarjeta bg-superficie text-tinta ${VARIANT[variant]} ${className}`.trim()}
    >
      {children}
    </Element>
  );
}
