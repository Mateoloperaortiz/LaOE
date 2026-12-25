import type { ButtonHTMLAttributes } from "react";

// Botón de la capa funcional (ADR-163). Cada pantalla tiene un solo botón principal. `buttonClass`
// viste igual un enlace (`AppLink`). El tamaño compacto es de la Operación (ADR-161).

type Variant = "principal" | "secundaria" | "enlace";
type Area = "mi-oe" | "operacion";
type Size = "normal" | "compacto";

type ButtonStyle = {
  variant?: Variant | undefined;
  area?: Area | undefined;
  size?: Size | undefined;
  onFloating?: boolean | undefined;
  className?: string | undefined;
};

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";

// En Mi OE la zona táctil mide al menos 44 px (ADR-158). En la Operación, 40 px con letra de 14 y
// 32 px con letra de 13 el compacto. Las esquinas salen de `--radius-control`: 14 px en Mi OE y 10
// px dentro del marco de escritorio.
const SIZE: Record<Area, Record<Size, string>> = {
  "mi-oe": {
    normal: "min-h-11 px-5 text-cuerpo",
    compacto: "min-h-11 px-4 text-secundario",
  },
  operacion: {
    normal: "min-h-10 px-4 text-[0.875rem] leading-5",
    compacto: "min-h-8 px-3 text-[0.8125rem] leading-[1.125rem]",
  },
};

const LOOK: Record<Variant, string> = {
  principal:
    "bg-accion text-accion-tinta no-underline hover:bg-[color-mix(in_oklab,var(--accion)_88%,var(--accion-tinta))]",
  secundaria:
    "bg-relleno text-titulo no-underline hover:bg-[color-mix(in_oklab,var(--relleno)_90%,var(--titulo))]",
  enlace: "text-enlace underline underline-offset-4 hover:decoration-2",
};

// Sobre una superficie que flota (la barra de acciones en lote, un aviso), el fondo es navy en claro y
// azul oscuro en oscuro, con texto paper: la principal va en paper con texto navy y la secundaria es un
// velo claro sobre la barra (R6-B).
const FLOATING_LOOK: Record<Variant, string> = {
  principal:
    "bg-oe-paper text-oe-navy no-underline hover:bg-[color-mix(in_oklab,var(--color-oe-paper)_88%,var(--color-oe-navy))]",
  secundaria:
    "bg-[rgb(246_246_246/0.14)] text-[var(--flota-tinta)] no-underline hover:bg-[rgb(246_246_246/0.22)]",
  enlace: "text-[var(--flota-tinta)] underline underline-offset-4 hover:decoration-2",
};

export function buttonClass({
  variant = "principal",
  area = "mi-oe",
  size = "normal",
  onFloating = false,
  className = "",
}: ButtonStyle = {}): string {
  const look = (onFloating ? FLOATING_LOOK : LOOK)[variant];
  const sized = variant === "enlace" ? "min-h-11 px-0" : SIZE[area][size];
  return `${BASE} ${sized} ${look} ${className}`.trim();
}

export function Button({
  variant,
  area,
  size,
  onFloating,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyle) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, area, size, onFloating, className })}
      {...props}
    />
  );
}
