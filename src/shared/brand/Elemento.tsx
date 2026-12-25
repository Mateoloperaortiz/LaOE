import type { SVGProps } from "react";
import { type EmblemElement, emblemPaths } from "./emblem-paths";

// Elementos gráficos del manual (07-marca.md §5) redibujados como SVG con relleno por token.
// Máximo uno o dos por composición; nunca sobre el logo ni sobre texto funcional.

export type ElementoTipo =
  | "estrella"
  | "destello"
  | "asterisco"
  | "barras"
  | "escalera"
  | "franjas"
  | "bucle"
  | "bucle-doble"
  | "espiral";

const shapes: Record<Exclude<ElementoTipo, EmblemElement>, React.ReactNode> = {
  asterisco: (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <ellipse key={angle} cx="50" cy="22" rx="9" ry="24" transform={`rotate(${angle} 50 50)`} />
      ))}
      <circle cx="50" cy="50" r="10" />
    </>
  ),
  escalera: (
    <>
      <rect x="0" y="75" width="22" height="25" />
      <rect x="26" y="50" width="22" height="50" />
      <rect x="52" y="25" width="22" height="75" />
      <rect x="78" y="0" width="22" height="100" />
    </>
  ),
  franjas: (
    <>
      {[4, 24, 44, 64, 84].map((y) => (
        <rect key={y} x="0" y={y} width="100" height="12" />
      ))}
    </>
  ),
  "bucle-doble": (
    <path
      d="M2 56 C 12 14, 38 14, 40 50 C 42 86, 18 86, 20 50 C 22 14, 50 14, 54 50 C 58 86, 34 86, 36 50 C 38 14, 68 12, 98 38"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
    />
  ),
};

type Props = Omit<SVGProps<SVGSVGElement>, "children"> & {
  tipo: ElementoTipo;
};

function isEmblem(tipo: ElementoTipo): tipo is EmblemElement {
  return Object.hasOwn(emblemPaths, tipo);
}

export function Elemento({ tipo, className = "", ...rest }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
      className={className}
      {...rest}
    >
      {isEmblem(tipo) ? (
        <path
          d={emblemPaths[tipo].d}
          fill={emblemPaths[tipo].strokeWidth ? "none" : "currentColor"}
          stroke={emblemPaths[tipo].strokeWidth ? "currentColor" : "none"}
          strokeWidth={emblemPaths[tipo].strokeWidth}
          strokeLinecap="round"
        />
      ) : (
        shapes[tipo]
      )}
    </svg>
  );
}
