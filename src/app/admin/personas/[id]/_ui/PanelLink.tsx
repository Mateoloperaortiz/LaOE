import type { ReactNode } from "react";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** El botón pequeño que abre un panel de la ficha desde su bloque. */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="boton-secundario self-start">
      {children}
    </Link>
  );
}
