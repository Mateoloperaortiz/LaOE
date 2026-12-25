import type { ReactNode } from "react";
import { requireActor } from "@/modules/identity";
import { loadGamificationSettings } from "@/modules/participation";
import { PointsNav } from "./_ui/PointsNav";

export default async function GhPointsLayout({ children }: { children: ReactNode }) {
  await requireActor("/app/gh-points");
  const settings = await loadGamificationSettings();
  return (
    <>
      {/* Con la gamificación apagada solo existe el resumen (ADR-067): no hay pestañas. */}
      {settings.enabled ? <PointsNav /> : null}
      {children}
    </>
  );
}
