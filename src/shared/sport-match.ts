/** Lo que se le puede pedir a un partido: seguirlo, reportarlo o mover su marcador. */
export const SPORT_MATCH_ACTIONS = [
  "claim",
  "release",
  "start",
  "point-home",
  "point-away",
  "undo-point",
  "score",
  "finish",
  "follow",
  "unfollow",
] as const;

/** Marcador de la OE (home) y del rival (away). Por sets, los puntos son del set actual. */
export interface SportScore {
  home: number;
  away: number;
  period: string;
  homeSets: number | null;
  awaySets: number | null;
}

export interface SportMatch {
  id: string;
  title: string;
  sport: string | null;
  opponent: string | null;
  scoreMode: "points" | "sets";
  location: string;
  startsAt: string;
  status: "scheduled" | "live" | "final";
  claimed: boolean;
  mine: boolean;
  canReport: boolean;
  following: boolean;
  version: number;
  score: SportScore | null;
  /** Detalle privado del partido. El calendario y las superficies compartidas omiten estos campos. */
  reporterName?: string | null;
  scoreUpdatedAt?: string | null;
  lastPointSide?: "home" | "away" | null;
}
