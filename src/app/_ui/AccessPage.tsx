import type { ReactNode } from "react";
import { LogoOE } from "@/shared/brand";
import { tList } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** Una pantalla angosta a la que se llega por un enlace del correo, con el logo que lleva al inicio. */
export function AccessPage({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-1 flex-col justify-center gap-8 px-4 py-12">
      <Link href="/" className="self-start text-titulo" aria-label={tList("T-038")[0]}>
        <LogoOE height={88} />
      </Link>
      {children}
    </main>
  );
}
