import type { ReactNode } from "react";
import { AppLink as Link } from "@/shared/ui/AppLink";

// El título de una tarjeta es su enlace; el pseudoelemento estira el área clicable a toda la tarjeta
// sin cambiarle el nombre accesible.
export function EnlaceTarjeta({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-current no-underline after:absolute after:inset-0 after:content-[''] hover:underline"
    >
      {children}
    </Link>
  );
}
