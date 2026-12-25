"use client";

import { usePathname } from "next/navigation";
import { POINT_PATHS } from "@/app/_lib/point-routes";
import { t, tLabels } from "@/shared/copy/client";
import { PillLink } from "./PillLink";

export function PointsNav() {
  const pathname = usePathname();
  const labels = tLabels("T-2402", POINT_PATHS);
  return (
    <nav aria-label={t("T-080")} className="mb-6 flex flex-wrap gap-2">
      {POINT_PATHS.map((href) => {
        const current = href === "/app/gh-points" ? pathname === href : pathname.startsWith(href);
        return (
          <PillLink key={href} href={href} current={current}>
            {labels[href] ?? href}
          </PillLink>
        );
      })}
    </nav>
  );
}
