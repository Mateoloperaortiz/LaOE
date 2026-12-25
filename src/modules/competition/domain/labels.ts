import { t, tLabels, tList } from "@/shared/copy";
import { POWER_TYPES, type Power } from "./powers-pure";
import type { MatchupView } from "./schedule-reads";
import type { Outcome } from "./scoring-pure";

export function powerName(power: Power): string {
  return tLabels("T-3040", POWER_TYPES)[power] ?? power;
}

/** Los tres desenlaces en el orden en que se ofrecen. */
export const OUTCOME_BUTTON_ORDER = [
  "A_WIN",
  "DRAW",
  "B_WIN",
] as const satisfies readonly Outcome[];

export function outcomeLabel(matchup: MatchupView, outcome: Outcome): string {
  if (outcome === "DRAW") return t("T-2847");
  const winner = outcome === "A_WIN" ? matchup.teamA : matchup.teamB;
  return t("T-2846", { equipo: winner.name });
}

/** El día en minúscula, como lo usan los textos («el jueves»). */
export function dayName(day: number): string {
  return (tList("T-3048")[day - 1] ?? String(day)).toLowerCase();
}
