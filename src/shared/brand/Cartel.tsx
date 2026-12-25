import type { ReactNode } from "react";
import { CommitteeLogo } from "./CommitteeLogo";
import { DecorativeIsotype } from "./LogoOE";

export type CartelVariant = "paper" | "azul" | "amarillo" | "naranja" | "navy";

type Props = {
  variant: CartelVariant;
  title: ReactNode;
  /** Nivel del encabezado del título. */
  level?: "h1" | "h2" | "h3";
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  committee?: { slug: string; name: string };
  /** Elemento gráfico opcional detrás del título. */
  element?: ReactNode;
  /** Isotipo decorativo a baja opacidad (activado por defecto). */
  isotype?: boolean;
  size?: "hero" | "tarjeta";
  className?: string;
  children?: ReactNode;
};

// Portada tipográfica en cinco fondos con textura (07-marca.md §7 y §9). No cambia con el tema.
export function Cartel({
  variant,
  title,
  level = "h2",
  eyebrow,
  subtitle,
  committee,
  element,
  isotype = true,
  size = "tarjeta",
  className = "",
  children,
}: Props) {
  const Heading = level;
  const isHero = size === "hero";
  return (
    <div
      data-variante={variant}
      className={`cartel ${variant === "paper" ? "border border-oe-blue-soft" : ""} ${isHero ? "min-h-[24rem] p-8 sm:p-12 lg:p-16" : "min-h-[15rem] p-6 sm:p-8"} flex flex-col ${className}`}
    >
      {isotype ? (
        <DecorativeIsotype
          size={isHero ? 460 : 240}
          className={`pointer-events-none absolute opacity-[0.1] ${isHero ? "-right-[22%] -bottom-[30%] max-sm:scale-[0.6] sm:-right-[8%] sm:-bottom-[24%]" : "-right-[18%] -bottom-[36%]"}`}
        />
      ) : null}
      {element ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {element}
        </div>
      ) : null}
      <div className="relative z-10 flex flex-1 flex-col gap-4">
        {committee ? (
          <CommitteeLogo slug={committee.slug} name={committee.name} size={isHero ? 140 : 72} />
        ) : null}
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <Heading
          className={`font-display uppercase ${isHero ? "text-display-lg sm:text-display-xl lg:text-[6.5rem] lg:leading-[0.9]" : "text-display-md"} font-black`}
        >
          {title}
        </Heading>
        {subtitle ? <p className="max-w-prose text-lg font-medium">{subtitle}</p> : null}
        {children}
      </div>
    </div>
  );
}
