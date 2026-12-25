// Solo lo usa `src/app` (ADR-197).

export { assertNothingInPlay, inPlayTotals, listMatchesInPlay } from "./domain/in-play";
export {
  cancelMarketAs,
  createMarketAs,
  marketStatusLabel,
  openMarketAs,
  placePredictionAs,
  resolveMarketAs,
  setMatchCapAs,
  ticketStatusLabel,
} from "./domain/predictions";
export { getMatchCap, listPredictionMatches, myPredictions, type OpenMatch } from "./domain/reads";
