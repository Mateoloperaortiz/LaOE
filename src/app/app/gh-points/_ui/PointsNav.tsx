"use client";

import { usePathname } from "next/navigation";
import { t, tLabels } from "@/shared/copy/client";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { HREFS } from "../point-routes";

// Pestañas de GH Points (T-2402). Con la gamificación apagada solo existe el resumen y no hay
// pestañas que mostrar.

export function PointsNav({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const labels = tLabels("T-2402", HREFS);
  if (!enabled) {
    return null;
  }
  return (
    <nav aria-label={t("T-080")} className="mb-6 flex flex-wrap gap-2">
      {HREFS.map((href) => {
        const current = href === "/app/gh-points" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${
              current ? "bg-oe-navy text-oe-paper" : "border border-borde text-titulo"
            }`}
          >
            {labels[href] ?? href}
          </Link>
        );
      })}
    </nav>
  );
}
