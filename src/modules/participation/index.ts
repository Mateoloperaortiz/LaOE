// API pública del módulo participation (ADR-035, ADR-038).

export type { ColorResult } from "./color-types";
export { listAgendaForPerson } from "./domain/agenda";
export { agendaEntries } from "./domain/agenda-pure";
export {
  APPLAUSE_MAX,
  deleteApplauseAs,
  giveApplauseAs,
  listApplauseReceived,
  listCommitteeApplause,
} from "./domain/applause";
export {
  type AssemblyOverviewRow,
  assemblyAdjustmentsFor,
  assemblyOverview,
  assemblyStatusFor,
  listTermAssemblies,
} from "./domain/assemblies";
export {
  ASSEMBLY_POLL_STATUSES,
  createPollAs,
  listPendingVotes,
  listPolls,
  listPollsForMember,
  pollOccasionId,
  setPollStatusAs,
  votePollAs,
} from "./domain/assembly-polls";
export {
  attendedRequired,
  requiredTotal,
  termAssemblyRequirement,
} from "./domain/assembly-pure";
export {
  type CollectionFamily,
  collectionFor,
  listFeaturedBadgesFor,
  unseenBadgesFor,
} from "./domain/badge-collection";
export {
  type AchievementRow,
  type BadgeRow,
  listAchievementsForPerson,
  listBadgeCatalogAdmin,
  listRevokedWithUsedBooster,
} from "./domain/badges";
export {
  boostCampaignInputSchema,
  listActiveBoostCampaignsForMember,
  listBoostCampaignsAdmin,
} from "./domain/boost-campaigns";
export {
  type BoosterView,
  boosterName,
  boosterOptions,
  listBoostersFor,
  listBoostersForTerm,
  listBoosterTargetsForMember,
} from "./domain/boosters";
export { getChallengeAdmin, listChallengesAdmin } from "./domain/challenge-admin-reads";
export { listParticipationsForPerson } from "./domain/challenge-participation";
export { listPendingReviews } from "./domain/challenge-review";
export {
  ChallengeAlreadySubmitted,
  EVIDENCE_TEXT_MAX,
  EVIDENCE_TEXT_MIN,
  type SubmitResult,
} from "./domain/challenge-submissions";
export { challengeInputSchema, hasGrantedRewards } from "./domain/challenges";
export {
  ATTENDANCE_CHOICES,
  ATTENDANCE_LISTS,
  type AttendanceChoice,
  CHECK_IN_DECISIONS,
  CHECK_IN_SOURCES,
  CHECK_IN_STATUSES,
  type CheckInDecision,
  type CheckInSource,
  type CheckInStatus,
  canExcuseMissedList,
  canRequestExcuse,
  isCompleteAttendance,
  type SelfCheckInEligibilityDenial,
  type SelfCheckInFacts,
  selfCheckInEligibilityDenial,
} from "./domain/check-in-pure";
export {
  type CheckInRow,
  listApprovedCheckInsForTerm,
  listCheckIns,
  listCheckInsForPerson,
  listExcusedCheckInsForTerm,
} from "./domain/check-in-reads";
export {
  excuseCheckIn,
  findCheckIn,
  listAttendedOccasionIdsForPersonInTerm,
  listExcusedOccasionIdsForPersonInTerm,
  type SelfCheckInResult,
} from "./domain/check-ins";
export { closingSummary, getTermStanding } from "./domain/closing";
export {
  getTodayColor,
  listColorRunsFor,
  nextColorRoundAs,
  startColorAs,
  submitColorRoundAs,
} from "./domain/color";
export {
  adjustPointsAs,
  adjustRequirementAs,
  cancelOccasionAs,
  checkInSelfAs,
  closeOccasionAs,
  closeTermPointsAs,
  createOccasionAs,
  createOccasionSeriesAs,
  decideCheckInAs,
  decideManyAs,
  hostCheckInAs,
  openOccasionAs,
  reverseEntryAs,
  rotateSecretAs,
  setRotatingCodeAs,
} from "./domain/commands";
export {
  type CommitteeRepresentationSummary,
  listAssemblyRepresentation,
  listCommitteeRepresentation,
  recomputeCommitteeAssembly,
} from "./domain/committee-assembly";
export { type CommitteeViability, listCommitteeViability } from "./domain/committee-viability";
export { VIABILITY_ALERTS } from "./domain/committee-viability-pure";
export {
  EVIDENCE_KEY_PATTERN,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_FILES,
  EVIDENCE_MIN_BYTES,
  EVIDENCE_TYPES,
  listEvidenceFilesFor,
  prepareEvidenceUpload,
  resolveEvidenceRedirect,
} from "./domain/evidence";
export { listCheckInsForExport } from "./domain/exports";
export {
  finishGame2048As,
  getTodayGame2048,
  listGame2048RunsFor,
  startGame2048As,
} from "./domain/game2048";
export { getGamerLeaderboard, getGamerProfile, listGamerHistoryFor } from "./domain/gamer";
export {
  annulParticipationAs,
  cancelBoostCampaignAs,
  cancelChallengeAs,
  createBoostCampaignsAs,
  createChallengeAs,
  createSpecialBadgeAs,
  discardEvidenceUploadAs,
  duplicateChallengeAs,
  grantBoosterAs,
  markSeenAs,
  publishChallengeAs,
  resumeReconciliationAs,
  reviewParticipationAs,
  revokeBoosterAs,
  setBoosterTargetAs,
  setFeaturedAs,
  startReconciliationAs,
  submitEvidenceAs,
  submitTriviaAs,
  updateChallengeAs,
} from "./domain/gamification-commands";
export { getGamificationLaunch, setGamificationEnabledAs } from "./domain/gamification-launch";
export { gamificationOverview } from "./domain/gamification-metrics";
export {
  challengeTakesBooster,
  dayKeyFor,
  gameEditionFor,
  occasionTakesBoost,
} from "./domain/gamification-pure";
export { COLLECTIVE_GOAL_METRICS, listActiveGoals } from "./domain/goals";
export {
  attendanceCell,
  attendanceChoices,
  excuseCell,
  occasionEnding,
  occasionKindLabel,
  occasionPointsText,
} from "./domain/labels";
export { LEAGUE_TIERS } from "./domain/league-pure";
export { myLeague } from "./domain/leagues";
export {
  balanceFor,
  type LedgerListRow,
  listEntriesFor,
  listEntriesForPerson,
  listLedger,
  type PredictionEntryKind,
  recordPredictionEntry,
} from "./domain/ledger";
export {
  levelCutoffsForTerm,
  levelFor,
  POINT_ENTRY_KINDS,
} from "./domain/ledger-pure";
export { buildLiveData, buildLiveSnapshot, checkInLink } from "./domain/live";
export {
  getChallengeForMember,
  listChallengesForMember,
  type MemberChallengeCard,
  type MemberChallengeDetail,
  nextChallengeForMember,
} from "./domain/member-challenges";
export { type GamificationSettings, loadGamificationSettings } from "./domain/member-context";
export {
  ASSEMBLY_KINDS,
  type AssemblyKind,
  cancelRevokesPoints,
  canOpenOccasion,
  OCCASION_CATEGORIES,
  type OccasionCategory,
  type OccasionKind,
  windowState,
} from "./domain/occasion-pure";
export {
  getOccasion,
  getOccasionByPublicId,
  getOccasionsByIds,
  listAthleticMatches,
  listMemberAgenda,
  listOccasions,
  listOccasionsBetween,
  listOccasionsForTerm,
  type OccasionListRow,
  type OccasionRow,
  searchOccasions,
} from "./domain/occasion-reads";
export { occasionInputSchema } from "./domain/occasions";
export { collectOwnParticipationData, listPresenceHistoryFor } from "./domain/own-data";
export { getTodayPanal, listPanalGamesFor, startPanalAs, submitPanalWordAs } from "./domain/panal";
export { activatePresenceNotice24hAs } from "./domain/presence-notice-policy";
export { getPresenceStreak } from "./domain/presence-streak";
export { peopleBoards, rankCommittees } from "./domain/rankings";
export {
  getReconciliationRun,
  listReconciliationRuns,
  reconciliationReport,
} from "./domain/reconciliation";
export { runReminders } from "./domain/reminders";
export {
  grantReward,
  listRewardsForPerson,
  releaseReward,
  rereserveReward,
  reserveReward,
  reverseReward,
} from "./domain/rewards";
export { rotatingCodeAt, secondsUntilRotation } from "./domain/rotating-code-pure";
export {
  type ReportedConflictView,
  reportConflictAs,
  reportedConflictsFor,
  resolveConflictAs,
  type ScheduleConflictView,
  weeklyScheduleConflicts,
} from "./domain/schedule-conflicts";
export { listCommitteeScores, listOccasionScores } from "./domain/scores";
export { semesterSummaryFor } from "./domain/semester-summary";
export {
  changeSportMatchAs,
  getSportMatch,
  getSportMatchDelivery,
  listSportMatches,
  listSportWidgetFixtures,
  SportMatchError,
  sportMatchCommand,
} from "./domain/sport-matches";
export {
  abandonSudokuAs,
  finishSudokuAs,
  getTodaySudoku,
  listSudokuRunsFor,
  startSudokuAs,
} from "./domain/sudoku";
export {
  answerSurveyAs,
  createSurveyInvites,
  getSurveyInviteForActor,
  listPendingSurveys,
  type OccasionSurveySummary,
  surveySummary,
  surveySummaryForCommittee,
} from "./domain/surveys";
export { SURVEY_TEXT_MIN } from "./domain/surveys-pure";
export { claimThresholdRewardAs, listThresholdRewardsFor } from "./domain/threshold-rewards";
export { getTodayGames, type TodayGame } from "./domain/today-games";
export {
  getTodayWordle,
  listWordleGamesFor,
  startWordleAs,
  submitWordleGuessAs,
} from "./domain/wordle";
export { runWordleReminder } from "./domain/wordle-reminder";
export type { Game2048Result, Game2048StartResult } from "./game2048-types";
export type { GamerGame, GamerProfile, GamerStanding } from "./gamer-types";
export type {
  BoosterState,
  BoosterTarget,
  ChallengeState,
  ChallengeSubmitReply,
} from "./gamification-types";
export {
  BADGE_FAMILIES,
  BOOSTER_KINDS,
  BOOSTER_STATES,
  CAMPAIGN_PERCENTS,
  CHALLENGE_AUDIENCES,
  CHALLENGE_KINDS,
  CHALLENGE_MAX_BASE_POINTS,
  CHALLENGE_STATES,
  challengePrize,
  MEMBER_CHALLENGE_STATES,
  TRIVIA_MAX_OPTIONS,
  TRIVIA_MAX_QUESTIONS,
} from "./gamification-types";
export { PANAL_CHECKPOINT_WORDS } from "./panal-engine";
export type { SudokuResult, SudokuStartResult } from "./sudoku-types";
