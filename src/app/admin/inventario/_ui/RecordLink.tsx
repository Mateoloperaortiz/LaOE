import type { ReactNode } from "react";
import { AppLink } from "@/shared/ui/AppLink";

/** El enlace de una fila que abre su registro al lado, sin mover la tabla. */
export function RecordLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <AppLink
      href={href}
      scroll={false}
      className="font-semibold text-tinta no-underline hover:underline"
    >
      {children}
    </AppLink>
  );
}
