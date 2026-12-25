import type { SportMatch } from "../../../../src/shared/sport-match";
import { t, tList } from "../copy";

export const sides = ["home", "away"] as const;
export const setsOf = { home: "homeSets", away: "awaySets" } as const;

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export function matchTeams(match: SportMatch) {
  const [home, away] = tList("T-5229");
  return { home, away: match.opponent || away };
}

/** El marcador en una línea: sets ganados o puntos. */
export function matchTally({ score, scoreMode }: SportMatch) {
  if (!score) return null;
  return scoreMode === "sets"
    ? t("T-5233", { local: score.homeSets ?? 0, visitante: score.awaySets ?? 0 })
    : `${score.home} – ${score.away}`;
}
