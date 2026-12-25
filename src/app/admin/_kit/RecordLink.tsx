import type { ReactNode } from "react";
import { AppLink } from "@/shared/ui/AppLink";

/** El enlace de una fila de `WorkTable` que abre su registro. */
export function RecordLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <AppLink href={href} className="font-semibold text-tinta no-underline hover:underline">
      {children}
    </AppLink>
  );
}
