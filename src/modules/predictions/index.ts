// API pública del módulo predictions (ADR-197): los pronósticos del Athletic con GH Points. Lo usa
// src/app y nadie más.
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
