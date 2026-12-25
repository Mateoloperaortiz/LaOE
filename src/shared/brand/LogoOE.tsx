import { t } from "@/shared/copy/client";

type Props = {
  /** Alto en píxeles CSS; el ancho sale de la proporción del logo vertical (565 × 770). */
  height?: number;
  className?: string;
};

// Conjunto vertical completo del logotipo como máscara monocroma; se pinta con currentColor,
// así la variante navy o blanca depende del fondo (07-marca.md §2).
export function LogoOE({ height = 72, className = "" }: Props) {
  return (
    <span
      role="img"
      aria-label={t("T-036")}
      className={`logo-mascara ${className}`}
      style={{
        height,
        width: Math.round((height * 565) / 770),
        maskImage: "url(/logos/oe.svg)",
        WebkitMaskImage: "url(/logos/oe.svg)",
      }}
    />
  );
}

type IsotypeProps = { size?: number; className?: string };

/** El isotipo solo, como elemento decorativo a baja opacidad (uso condicionado del manual). */
export function DecorativeIsotype({ size = 240, className = "" }: IsotypeProps) {
  return (
    <span
      aria-hidden="true"
      className={`logo-mascara ${className}`}
      style={{
        width: size,
        height: size,
        maskImage: "url(/logos/isotipo.svg)",
        WebkitMaskImage: "url(/logos/isotipo.svg)",
      }}
    />
  );
}
