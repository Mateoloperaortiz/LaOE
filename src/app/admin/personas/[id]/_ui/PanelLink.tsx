import type { ReactNode } from "react";
import { AppLink as Link } from "@/shared/ui/AppLink";

export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="boton-secundario self-start">
      {children}
    </Link>
  );
}
