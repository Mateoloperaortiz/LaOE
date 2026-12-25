import type { ReactNode } from "react";
import { AppLink as Link } from "@/shared/ui/AppLink";

export const SURFACE = "rounded-tarjeta border border-superficie-borde bg-superficie sombra-flota";

export function Block({
  id,
  title,
  link,
  children,
}: {
  id: string;
  title: string;
  link?: { href: string; label: string } | undefined;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={id} className="titulo-seccion">
          {title}
        </h2>
        {link ? (
          <Link
            href={link.href}
            className="text-secundario text-enlace underline underline-offset-4"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}
