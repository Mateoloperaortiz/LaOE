export const GAMER_GAMES = ["WORDLE", "GAME2048", "SUDOKU", "PANAL", "COLOR"] as const;
export type GamerGame = (typeof GAMER_GAMES)[number];

export interface GamerParticipation {
  personId: string;
  day: string;
  game: GamerGame;
}

/** Un crédito vivo del ledger; Panal puede aportar varios a una sola participación. */
export interface GamerCredit extends GamerParticipation {
  points: number;
}

export const GAMER_RANKING_METRICS = ["POINTS", "PARTICIPATIONS"] as const;
export type GamerRankingMetric = (typeof GAMER_RANKING_METRICS)[number];

export interface GamerStanding {
  personId: string;
  name: string;
  anonymized: boolean;
  points: number | null;
  participations: number;
  activeDays: number;
  rank: number;
}

export interface GamerMilestone {
  days: 3 | 7 | 30;
  reachedOn: string | null;
}

export interface GamerProfile {
  launched: boolean;
  points: number | null;
  /** Nulo cuando el cierre anterior no guardó una clasificación gamer. */
  rankingMetric: GamerRankingMetric | null;
  participations: number;
  activeDays: number;
  rank: number | null;
  totalPlayers: number;
  currentStreak: number;
  longestStreak: number;
  todayGames: GamerGame[];
  weekWildcardUsed: boolean;
  milestones: GamerMilestone[];
  nextMilestone: number | null;
}
