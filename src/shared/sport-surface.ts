import type { SportMatch } from "./sport-match";

type CopyLookup = (
  code: "T-5264" | "T-5265" | "T-5266" | "T-5267",
  values?: Record<string, string | number>,
) => string;

export function sportSurfaceTitle(match: Pick<SportMatch, "opponent" | "title">, t: CopyLookup) {
  return match.opponent ? t("T-5267", { opponent: match.opponent }) : match.title;
}

/** El teléfono y los envíos APNs/FCM dibujan la misma revisión del marcador. */
export function sportSurfaceState(
  match: Pick<
    SportMatch,
    "opponent" | "title" | "status" | "sport" | "score" | "scoreMode" | "version"
  >,
  t: CopyLookup,
) {
  const { score } = match;
  if (!score || match.status === "scheduled") return null;
  const scoredBySets =
    match.scoreMode === "sets" && score.homeSets !== null && score.awaySets !== null;
  return {
    title: sportSurfaceTitle(match, t),
    score: scoredBySets ? `${score.homeSets}–${score.awaySets}` : `${score.home}–${score.away}`,
    detail: [
      t(match.status === "final" ? "T-5265" : "T-5266"),
      match.sport,
      score.period,
      scoredBySets && match.status === "live"
        ? t("T-5264", { home: score.home, away: score.away })
        : null,
    ]
      .filter(Boolean)
      .join(" · "),
    version: match.version,
  };
}
