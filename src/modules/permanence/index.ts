// API pública del módulo permanence (ADR-036).

export { listAvailabilityWorkGroups } from "./domain/availability";
export { boardExportRows, boardIndicators } from "./domain/board";
export { BOARD_COMMITTEE_STATES, boardComposition } from "./domain/board-composition";
export {
  grantPermanenceBonusAs,
  type PermanenceBonusGroup,
  permanenceBonusInputSchema,
  previewPermanenceBonus,
} from "./domain/bonuses";
export {
  applyDecisions,
  CLOSING_FILTERS,
  type ClosingPersonRow,
  type ClosingSummary,
  closeTermPermanenceAs,
  confirmAllProposedAs,
  confirmDecisionsAs,
  decisionInputSchema,
  filterClosingRows,
  listClosingRows,
  listPersonDecisions,
} from "./domain/closing";
export {
  COMPLIANCE_FILTERS,
  type ComplianceRow,
  complianceSummary,
  listCompliance,
} from "./domain/compliance";
export {
  closeEditionFollowUpAs,
  editionClosure,
  editionHandovers,
  editionLog,
  editionsPendingClosure,
  listEditionFollowUps,
  myEditionHandovers,
  saveEditionEntryAs,
  saveEditionHandoverAs,
} from "./domain/edition-follow-up";
export {
  countPendingFor,
  evaluateAs,
  evaluationInputSchema,
  listEvaluationTray,
  type TrayMember,
} from "./domain/evaluations";
export { loadPeopleFacts, loadPermanenceConfig, loadRules, loadTermFacts } from "./domain/facts";
export {
  assignCompanionAs,
  listCapMembers,
  listCommitteeLog,
  listCompanions,
  roleQuestions,
  saveCapEntryAs,
  saveTemplateAs,
  templateQuestions,
} from "./domain/follow-up";
export { FOLLOW_UP_KINDS, questionsFromText } from "./domain/follow-up-pure";
export { applyMemberImportAs, previewMemberImport } from "./domain/group-import";
export {
  type GroupDetail,
  type GroupMemberView,
  type GroupRef,
  getGroup,
  getGroupDetail,
  isOfficeDecorationGroup,
  listGroupIdsOf,
  listGroupOptions,
  listGroupRefs,
  listGroups,
  listMyGroupRoles,
  type WorkGroupRow,
} from "./domain/group-reads";
export {
  addMembersAs,
  createGroupAs,
  evaluatorIdsSchema,
  groupJoinBlocker,
  removeMemberAs,
  seedWorkCommitteesAs,
  setEvaluatorsAs,
} from "./domain/groups";
export {
  complianceLabel,
  conditionLabel,
  decisionLabel,
  evaluationLabel,
  groupKindLabel,
} from "./domain/labels";
export {
  grantManualCreditAs,
  leaderScoreInputSchema,
  listLeaderScores,
  listManualCredits,
  manualCreditInputSchema,
  scoreCriterionAs,
} from "./domain/leader-scores";
export {
  configureMacroeventGroupAs,
  findMacroeventGroup,
  prepareMacroeventGroupAs,
} from "./domain/macroevents";
export { mandatoryCounts } from "./domain/mandatory-counts";
export { getPersonPermanence } from "./domain/my-permanence";
export { runNotices } from "./domain/notices";
export { collectOwnPermanenceData } from "./domain/own-data";
export {
  APPLIES_TO,
  COMMITTEE_FILTERS,
  COMPUTATIONS,
  type Computation,
  GROUP_MODES,
  type MacroeventGroupKind,
  NEW_MEMBERS_FILTERS,
  RULE_CATEGORIES,
  RULE_OCCASION_KINDS,
  type Rule,
  type RuleInputValues,
  ruleInputSchema,
  WORK_GROUP_KINDS,
  type WorkGroupKind,
} from "./domain/params";
export {
  computePerson,
  deviatesFromNominal,
  evaluationWindow,
  type Notice,
  resultEvaluatorIds,
} from "./domain/permanence-pure";
export {
  COMMITTEE_DECISIONS,
  type CommitteeResult,
  type CriterionResult,
  DECISION_KINDS,
  type DecisionKind,
  EVALUATIONS,
  type Evaluation,
  type GroupStanding,
  type MandatoryView,
  PERSON_DECISIONS,
  type PersonPermanence,
} from "./domain/permanence-types";
export {
  applyTemplateAs,
  commentTableAs,
  copyFromPreviousTermAs,
  createRuleAs,
  deleteRuleAs,
  getTableView,
  listTableViews,
  lockAllCommitteeTablesAs,
  previewImpact,
  setTableLockAs,
  type TableRef,
  type TableView,
  tableViewOf,
  updateRuleAs,
} from "./domain/rules";
export { parseResults } from "./domain/snapshot-pure";
export {
  freezeSnapshots,
  getSnapshot,
  listSnapshots,
  recomputeSnapshots,
  requestRecomputeAs,
} from "./domain/snapshots";
export { macroeventAreas, teamAreaLabel } from "./domain/team-areas";
export {
  listTeamParticipations,
  saveMacroeventMemberAs,
  teamMemberInputSchema,
} from "./domain/team-members";
export { referenceCommitteeRules, referenceGeneralRules } from "./domain/templates";
export {
  hasCmlMembershipInTerm,
  hasWorkCommitteeMembership,
  isCafMember,
  isCapMember,
  leadsWorkCommittee,
  listWorkCommitteeMemberIds,
  listWorkCommitteeTermIds,
} from "./domain/work-committees";
