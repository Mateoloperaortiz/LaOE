// API pública del módulo competition (ADR-089): The Games, la competencia por equipos de Días EAFIT.
export {
  type CompetitionActor,
  type CompetitionRoles,
  competitionRoles,
  listMyCompetitionRoles,
  type MyCompetitionRole,
  THE_GAMES_ROLE_CODE,
} from "./domain/access";
export { MARKET_STATUSES, type MarketStatus } from "./domain/betting-pure";
export { formatTeamCode, normalizeTeamCode, TEAM_CODE_LENGTH } from "./domain/codes-pure";
export * from "./domain/commands";
export {
  COMPETITION_STATUSES,
  type CompetitionStatus,
  isClosedCompetition,
} from "./domain/competition-status-pure";
export { STAFF_ROLES } from "./domain/crew";
export {
  type BaseCrew,
  type CaptainRow,
  listCaptains,
  listStaff,
  listStaffFor,
  listSupport,
  type StaffRow,
  type SupportRow,
} from "./domain/crew-reads";
export type { RotationMatchupsResult } from "./domain/day-schedule";
export { EXTRA_KINDS } from "./domain/extras";
export {
  type EnterHubResult,
  getHubState,
  getHubTeam,
  type HubTeam,
  hubAddress,
  hubCookieValue,
  hubSessionFromCookie,
} from "./domain/hub";
export {
  HUB_API_PATH,
  HUB_COOKIE,
  HubBetError,
  type HubBetRejection,
  type HubSession,
  type HubState,
  hubStateSchema,
} from "./domain/hub-pure";
export { matchupStage, rivalOf, rivalStartsAt, teamOn } from "./domain/judge-pure";
export { judgeView } from "./domain/judge-reads";
export { type JuryTeamResult, PODIUM_POINTS, podiumTie } from "./domain/jury-pure";
export {
  crewByRole,
  dayName,
  OUTCOME_BUTTON_ORDER,
  outcomeLabel,
  powerName,
  scheduleIssueText,
} from "./domain/labels";
export {
  creditBalances,
  listMarkets,
  listTeamBetReturns,
  type MarketView,
} from "./domain/market-reads";
export type { PlaceBetResult } from "./domain/markets";
export type { ImportPowersResult } from "./domain/powers";
export {
  GRANT_STATES,
  POWER_EFFECTS,
  POWER_RULES,
  POWER_SIDES,
  POWER_SLUGS,
  POWER_TYPES,
  type Power,
  type PowerDetail,
  type PowerEffect,
  type PowerSide,
} from "./domain/powers-pure";
export {
  type JudgeMatchupPowers,
  listPowerBoard,
  type PowerBoard,
  type PowerBoardGrant,
  type PowerBoardTeam,
  type PowerBoardUse,
} from "./domain/powers-reads";
export {
  type AnnouncementRow,
  type BaseRow,
  type CompetitionRow,
  getCompetition,
  getCompetitionBySlug,
  listAnnouncements,
  listBases,
  listCompetitions,
  listRegistrationCandidates,
  listTeams,
  type RegistrationCandidate,
  TEAM_NAME_FIELD,
  type TeamRow,
} from "./domain/reads";
export { clearRouteMemo, getTeamRoute } from "./domain/route";
export { type RouteStop, type TeamRoute, teamRouteSchema } from "./domain/route-pure";
export {
  RUBRIC_LEVELS,
  RUBRIC_MAX_SCORE,
  RUBRIC_MIN_SCORE,
  type RubricLevel,
} from "./domain/rubric-pure";
export type { ImportDayResult } from "./domain/schedule-import";
export {
  DAYS,
  type Day,
  ROTATION_STATUSES,
  SCHEDULE_ISSUE_KINDS,
  type ScheduleIssue,
  type ScheduleReport,
  validateSchedule,
} from "./domain/schedule-pure";
export {
  getLiveRotations,
  getRotation,
  getScheduleForValidation,
  listPendingMatchups,
  listRotations,
  type MatchupView,
  type RotationSummary,
  type RotationView,
} from "./domain/schedule-reads";
export {
  type ExtraRubricTeam,
  type ExtraView,
  listExtras,
  listLedger,
  listStandings,
  type Standings,
} from "./domain/score-reads";
export { BASE_KINDS, type BaseKind, OUTCOMES, type Outcome, POINTS } from "./domain/scoring-pure";
export { clearShowcaseMemo, getShowcase } from "./domain/showcase";
export {
  ANNOUNCEMENT_LEVELS,
  SHOWCASE_VERSION,
  type Showcase,
  showcaseSchema,
} from "./domain/showcase-pure";
export type { ImportStaffResult, StaffPreviewBase } from "./domain/staff-import";
export { STAFF_SHEET_ROLES, SUPPORT_ROLES } from "./domain/staff-import-pure";
export type { StandingRow } from "./domain/standings-pure";
export { teamLabel } from "./domain/team-pure";
export { type IssuedCode, TEAM_STATUSES } from "./domain/teams";
export { getRecordingTracker, type RecordingTracker, type TrackerBase } from "./domain/tracking";
export type { BaseState, DelayRow, JudgeNudge, RecordedBy } from "./domain/tracking-pure";
