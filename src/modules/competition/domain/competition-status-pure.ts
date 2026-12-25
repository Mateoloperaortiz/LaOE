export const COMPETITION_STATUSES = ["DRAFT", "LIVE", "FINISHED", "ARCHIVED"] as const;
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[number];

/** Terminada o archivada: ya no admite cambios. */
export function isClosedCompetition(status: CompetitionStatus): boolean {
  return status === "FINISHED" || status === "ARCHIVED";
}
