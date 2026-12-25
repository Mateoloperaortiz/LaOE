import { redirect } from "next/navigation";
import { loadGamificationSettings } from "@/modules/participation";

/** Con la gamificación apagada, sus pantallas vuelven al resumen (ADR-067). */
export async function requireGamification(): Promise<void> {
  const settings = await loadGamificationSettings();
  if (!settings.enabled) redirect("/app/gh-points");
}
