import type { ReactNode } from "react";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** El botón pequeño que abre un panel de la ficha desde su bloque. */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="boton-secundario min-h-9 self-start px-4 py-1 text-sm">
      {children}
    </Link>
  );
}
