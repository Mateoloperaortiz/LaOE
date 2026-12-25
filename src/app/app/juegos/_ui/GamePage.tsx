import type { ReactNode } from "react";
import { t } from "@/shared/copy";
import { AppLink as Link } from "@/shared/ui/AppLink";

/** El marco de un juego: la vuelta a la biblioteca, su nombre y el tablero. */
export function GamePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/app/juegos" className="text-sm font-semibold">
        {t("T-2621")}
      </Link>
      <h1 className="text-display-lg">{title}</h1>
      {children}
    </div>
  );
}
