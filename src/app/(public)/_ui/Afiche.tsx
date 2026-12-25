import type { ReactNode } from "react";
import { type CartelVariant, Elemento, type ElementoKind } from "@/shared/brand";

type AficheProps = {
  variant: CartelVariant;
  title: ReactNode;
  /** La portada lleva el titular más grande; las demás páginas, el tamaño de página. */
  size?: "portada" | "pagina";
  eyebrow?: ReactNode;
  lead?: ReactNode;
  /** Al lado del titular: imagen publicada, elemento de la marca o herramienta del directorio. */
  visual?: ReactNode;
  className?: string;
  children?: ReactNode;
};

// El afiche del portal (ADR-189): una banda de borde a borde con los colores y el grano de un
// cartel. Como el cartel, no cambia con el tema. Abre cada página con su título a tamaño de afiche.
export function Afiche({
  variant,
  title,
  size = "pagina",
  eyebrow,
  lead,
  visual,
  className = "",
  children,
}: AficheProps) {
  return (
    <header
      className={`cartel portal-afiche ${className}`}
      data-variante={variant}
      data-tamano={size}
    >
      <div className="portal-afiche-inner">
        <div className="portal-afiche-texto">
          {eyebrow ? <div className="portal-afiche-eyebrow">{eyebrow}</div> : null}
          <h1>{title}</h1>
          {lead ? <p className="portal-afiche-bajada">{lead}</p> : null}
          {children}
        </div>
        {visual ? <div className="portal-afiche-visual">{visual}</div> : null}
      </div>
    </header>
  );
}

const ACCENTED_WORDS = 2;

/** Título con las últimas palabras en otro color de la paleta, como en los carteles del manual. */
export function AccentedTitle({ text }: { text: string }) {
  const words = text.trim().split(/\s+/);
  const plainText = words.slice(0, -ACCENTED_WORDS).join(" ");
  return (
    <>
      {plainText ? (
        <>
          <span>{plainText}</span>
          <br />
        </>
      ) : null}
      <span className="portal-afiche-acento">{words.slice(-ACCENTED_WORDS).join(" ")}</span>
    </>
  );
}

type RoundSealProps = {
  top: string;
  main: string;
  bottom?: string;
  color?: "amarillo" | "naranja";
  position?: "abajo" | "arriba";
};

/** Sello redondo del afiche: un dato corto en la condensada («Desde 1987», «Faltan 3 días»). */
export function RoundSeal({
  top,
  main,
  bottom,
  color = "amarillo",
  position = "abajo",
}: RoundSealProps) {
  return (
    <p className="portal-sello-redondo" data-color={color} data-posicion={position}>
      <span>{top}</span> <span className="portal-sello-grande">{main}</span>
      {bottom ? (
        <>
          {" "}
          <span>{bottom}</span>
        </>
      ) : null}
    </p>
  );
}

type PanelProps = {
  element: ElementoKind;
  children?: ReactNode;
};

/** El lado gráfico del afiche: un elemento de la marca, o la imagen que llegue como hijo. */
export function GraphicPanel({ element, children }: PanelProps) {
  return (
    <div className="portal-panel">
      <div className="portal-panel-arte">
        <Elemento kind={element} className="portal-panel-elemento" />
        <Elemento kind="destello" className="portal-panel-destello" />
      </div>
      <span className="portal-panel-barras" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {children}
    </div>
  );
}
