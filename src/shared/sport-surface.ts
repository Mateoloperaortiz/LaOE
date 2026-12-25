import type { SportMatch } from "./sport-match";

type Text = (
  code: "T-5264" | "T-5265" | "T-5266" | "T-5267",
  values?: Record<string, string | number>,
) => string;

export function sportSurfaceTitle(match: Pick<SportMatch, "opponent" | "title">, text: Text) {
  return match.opponent ? text("T-5267", { opponent: match.opponent }) : match.title;
}

/** El teléfono y los envíos APNs/FCM dibujan la misma revisión del marcador. */
export function sportSurfaceState(
  match: Pick<
    SportMatch,
    "opponent" | "title" | "status" | "sport" | "score" | "scoreMode" | "version"
  >,
  text: Text,
) {
  const { score } = match;
  if (!score || match.status === "scheduled") return null;
  const sets = match.scoreMode === "sets" && score.homeSets !== null && score.awaySets !== null;
  return {
    title: sportSurfaceTitle(match, text),
    score: sets ? `${score.homeSets}–${score.awaySets}` : `${score.home}–${score.away}`,
    detail: [
      text(match.status === "final" ? "T-5265" : "T-5266"),
      match.sport,
      score.period,
      sets && match.status === "live"
        ? text("T-5264", { home: score.home, away: score.away })
        : null,
    ]
      .filter(Boolean)
      .join(" · "),
    version: match.version,
  };
}
