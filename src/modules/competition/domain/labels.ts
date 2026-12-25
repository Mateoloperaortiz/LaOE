import { t, tLabels, tList } from "@/shared/copy";
import { SUPPORT_ROLES } from "./crew";
import type { BaseCrew } from "./crew-reads";
import { POWER_TYPES, type Power } from "./powers-pure";
import { SCHEDULE_ISSUE_KINDS, type ScheduleIssue } from "./schedule-pure";
import type { MatchupView } from "./schedule-reads";
import type { Outcome } from "./scoring-pure";
import { STAFF_SHEET_ROLES } from "./staff-import-pure";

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

/** Quién acompaña al líder en una base (ADR-101), con el rótulo de cada función que tiene a alguien. */
export function crewByRole(crew: BaseCrew): { label: string; names: string }[] {
  const labels = tLabels("T-3155", STAFF_SHEET_ROLES);
  return SUPPORT_ROLES.flatMap((role) =>
    crew[role].length > 0 ? [{ label: labels[role], names: crew[role].join(", ") }] : [],
  );
}

/** El día en minúscula, como lo usan los textos («el jueves»). */
export function dayName(day: number): string {
  return (tList("T-3048")[day - 1] ?? String(day)).toLowerCase();
}

/** Un problema del validador con los nombres de los equipos y las bases, por id. */
export function scheduleIssueText(
  issue: ScheduleIssue,
  names: ReadonlyMap<string, string>,
): string {
  const label = tLabels("T-2841", SCHEDULE_ISSUE_KINDS)[issue.kind] ?? issue.kind;
  const nameOf = (id: string) => names.get(id) ?? id;
  if ("teamAId" in issue) return `${label}: ${nameOf(issue.teamAId)} · ${nameOf(issue.teamBId)}`;
  const parts = [
    "rotation" in issue ? t("T-2837", { n: issue.rotation, dia: issue.day }) : null,
    "teamId" in issue ? nameOf(issue.teamId) : null,
    "baseId" in issue ? nameOf(issue.baseId) : null,
  ].filter(Boolean);
  return `${label}: ${parts.join(" · ")}`;
}
