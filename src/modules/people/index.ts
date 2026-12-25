// API pública del módulo people.

export {
  belongsToday,
  canParticipate,
  MEMBERSHIP_STATUSES,
  type MembershipStatus,
  membershipStatusLabel,
  participatesToday,
  SIGN_IN_STATUSES,
  type SignInAccess,
  signInAccess,
} from "./domain/access-pure";
export {
  type AdmitInput,
  admitInputSchema,
  admitPerson,
  isInstitutionalEmail,
} from "./domain/admission";
export { listAlumniByYear } from "./domain/alumni";
export {
  APPOINTMENT_KINDS,
  BOARD_SEATS,
  type BoardSeat,
  isBoardSeat,
} from "./domain/appointment-kinds";
export {
  appointmentInputSchema,
  appointmentLabel,
  BOARD_APPOINTMENT_KINDS,
} from "./domain/appointments";
export { listAvailabilityCommittees, listAvailabilityPeople } from "./domain/availability";
export { assertBenefitsAvailable, assertNotSuspended } from "./domain/benefits";
export {
  BOARD_DECISIONS,
  type BoardDecision,
  boardApprovalLabel,
  boardSeatLabel,
  isPresidency,
  notifyApproval,
  notifySeat,
  readBoardDecision,
  requireApprovalAuthority,
} from "./domain/board-approval";
export {
  type BoardEventRow,
  boardCalendarStatus,
  calendarAreaSeat,
  cancelBoardEventAs,
  createBoardEventAs,
  getBoardEvent,
  listBoardEventsBetween,
  updateBoardEventAs,
} from "./domain/board-calendar";
export {
  BOARD_CALENDAR_AREAS,
  type BoardCalendarArea,
} from "./domain/board-calendar-pure";
export {
  currentSeatAuthority,
  currentSeatDeciders,
  seatAuthorityInTerm,
  seatDeciders,
  seatsDecidedBy,
} from "./domain/board-seats";
export {
  type CandidacyApprovalView,
  decideCandidacyAs,
  myCandidacies,
  pendingCandidacies,
  requestCandidacyAs,
} from "./domain/candidacies";
export {
  areasFor,
  COMMITTEE_AREA_KEYS,
  COMMITTEE_CAPABILITIES,
  type CommitteeArea,
  type CommitteeCapability,
} from "./domain/capabilities";
export {
  addAppointmentAs,
  addCommitteeMemberAs,
  addMacroeventDirectorAs,
  admitPersonAs,
  anonymizePersonAs,
  changeMembershipStatusAs,
  createPersonAs,
  decideSanctionAs,
  endMembershipAs,
  leaveCommitteeAs,
  reactivateMembershipAs,
  recordConsentAs,
  recordSanctionAs,
  removeAppointmentAs,
  requestCommitteeRemovalAs,
  requestDeletionAs,
  revokeConsentAs,
  revokeSanctionAs,
  setCommitteeMembershipsAs,
  setMemberRolesAs,
  setOwnPhotoAs,
  setPersonTagsAs,
  setProbationAs,
  setRepresentativeAs,
  updateCommitteeProfileAs,
  updateOwnContactAs,
  updatePersonAs,
} from "./domain/commands";
export {
  listCommitteesMissingRequiredRoles,
  listMyCommitteeCapabilities,
  listScopeDirectorIds,
  type MissingRequiredRoles,
} from "./domain/committee-capabilities";
export {
  type RosterActorContext,
  removalRequestSchema,
  rosterChangeSchema,
} from "./domain/committee-direction";
export {
  assignedRoleLabel,
  committeeRolesLabel,
  MEMBER_ROLE,
  type RoleView,
} from "./domain/committee-direction-pure";
export {
  type CommitteeMembershipInput,
  type CurrentCommittees,
  committeeMembershipInputSchema,
  committeeMembershipTitle,
  getCurrentCommittees,
  getCurrentCommitteesForUpdate,
  listCommitteeMembershipsByTerm,
  setCommitteeMemberships,
} from "./domain/committee-memberships";
export {
  type CommitteeRef,
  type CommitteeStatus,
  committeeProfileSchema,
  createCommittee,
  getPublishedCommittee,
  isCommitteeSlug,
  listAllCommittees,
  listCommitteesByIds,
  listCommitteesForSelection,
  listLiveCommitteeIds,
  listPublishedCommittees,
  type PublicCommittee,
  searchCommittees,
} from "./domain/committees";
export {
  CONSENT_PURPOSES,
  type ConsentState,
  consentText,
  hasLiveConsent,
  isSelfManagedPurpose,
  listConsents,
  listLiveConsentHolders,
  OPTIONAL_PURPOSES,
  recordConsent,
  SELF_MANAGED_PURPOSES,
} from "./domain/consents";
export {
  type InternalCommittee,
  type InternalRoster,
  isInInternalRoster,
  listDirectory,
  listInternalCommittees,
  listInternalRoster,
  type RosterMember,
} from "./domain/directory";
export {
  type GhReviewRubric,
  getGhReviewRubric,
  ghRubricInput,
  saveGhReviewRubricAs,
} from "./domain/gh-review";
export {
  listCommitteeHandover,
  listHandoverDocsFor,
  saveHandoverAs,
  verifyHandoverAs,
} from "./domain/handover";
export { honoraryFacts } from "./domain/honorary";
export {
  type HonoraryEligibility,
  honoraryEligibility,
} from "./domain/honorary-pure";
export { leaveUntilError, leaveWindow } from "./domain/leave-pure";
export {
  type LogisticsSourceView,
  listLogisticsSources,
  resolveLogisticsSource,
  setLogisticsDirectorAs,
} from "./domain/logistics";
export {
  decideMacroeventReactivationAs,
  getMacroeventGovernance,
  proposeMacroeventReactivationAs,
  recordMacroeventElectionAs,
  reviewMacroeventAs,
} from "./domain/macroevent-governance";
export {
  electionChecksFor,
  electionRecordSchema,
  GOVERNANCE_YEARS,
  governanceYearSchema,
  MACROEVENT_ORIGINS,
  MACROEVENT_STATUSES,
  REACTIVATION_STATUSES,
} from "./domain/macroevent-governance-pure";
export {
  isEditionOfficer,
  isMacroeventDirector,
  listDirectedEditionIds,
  listMacroeventBoard,
  listMacroeventRoles,
  listMyMacroeventSeats,
  MACROEVENT_ROLE_CODES,
  myEditionOffices,
  requireEditionOfficer,
  requireEditionTerm,
} from "./domain/macroevent-seats";
export { listMarketingDirectors, marketingParticipants } from "./domain/marketing-directors";
export {
  type EligibleMember,
  searchCommitteeMembers,
  searchEligibleMembers,
} from "./domain/member-search";
export {
  changeMembershipStatus,
  changeStatusSchema,
  endMembership,
  endMembershipSchema,
  listExpiredLeaves,
  MEMBERSHIP_END_REASONS,
  reactivateSchema,
} from "./domain/membership";
export { onMembershipEnded, purgeIfMembershipEnded } from "./domain/membership-ended";
export { type MentorshipPerson, mentorshipsFor } from "./domain/mentorship";
export {
  collectPersonalData,
  ownContactSchema,
} from "./domain/own-data";
export {
  type ActiveMemberRef,
  findMemberByEmail,
  findMembersByEmails,
  findPersonByEmail,
  getMembershipRef,
  getPeopleByIds,
  getPresenceMembershipHistory,
  isOperative,
  listActiveMemberRefs,
  listMailingRefs,
  listMemberAgendaScopes,
  listMemberRefsByStatus,
  listMembershipPersonIds,
  listMembershipStatuses,
  type MembershipRef,
  searchMembersByName,
  searchPeople,
} from "./domain/people-reads";
export { getPerson360, type Person360 } from "./domain/person-360";
export { personContactOf, personNameOf } from "./domain/person-names";
export {
  DOCUMENT_TYPE_CODES,
  formatBirthDate,
  normalizePhone,
} from "./domain/person-pure";
export {
  createPerson,
  findOrCreatePersonFromForm,
  getPersonRecord,
  lockPersonAnonymization,
  PERSON_STAGES,
  personInputSchema,
} from "./domain/persons";
export {
  listLiveDirectionForTerm,
  listRepresentatives,
  REPRESENTATIVE_ROLES,
  type RepresentativeView,
} from "./domain/representatives";
export {
  groupRoleHistory,
  partitionRoleHistory,
  type RoleHistoryEntry,
} from "./domain/role-history";
export { type CommitteeRoleRow, listCommitteeRoles } from "./domain/roles";
export {
  applyRosterImportAs,
  discardRosterImportAs,
  recordLeaderGrantsAs,
} from "./domain/roster-apply";
export { ROSTER_MAX_BYTES } from "./domain/roster-file";
export { HEADER_ALIASES, ROSTER_COLUMNS, type RosterColumn } from "./domain/roster-file-pure";
export {
  createRosterPreviewAs,
  getRosterPreview,
  type PreviewRow,
  type RosterPreview,
  remapRosterPreviewAs,
  rosterColumnCountSchema,
} from "./domain/roster-preview";
export {
  COMMITTEE_SANCTION_KINDS,
  SANCTION_KINDS,
  type SanctionScope,
} from "./domain/sanction-pure";
export {
  listExpulsionWarnings,
  listPendingSanctions,
  listSanctionsForPerson,
  listSanctionsOfTerm,
  type SanctionListRow,
  type SanctionView,
  sanctionInputSchema,
  sanctionStateFor,
} from "./domain/sanctions";
export {
  findPeopleByFilter,
  getSegment,
  listAllSegments,
} from "./domain/segments";
export {
  findEligibleMemberByEmail,
  getMemberSummary,
  listSignInMemberIds,
} from "./domain/sign-in-members";
export {
  committeeMembersAmong,
  getSocialVisible,
  listCommitteeMates,
  setSocialVisibleAs,
  socialVisibleIds,
} from "./domain/social";
export { markApplicant } from "./domain/stage";
export { addPersonTags, listAllTags, listPersonTags, type TagRow } from "./domain/tags";
export {
  listAppointmentsForTerm,
  listCommitteeIdsForPersonInTerm,
  listTermCommitteeMembers,
  listTermRoster,
  type TermCommitteeMember,
  type TermRosterRow,
} from "./domain/term-members";
export { probationInputSchema } from "./domain/term-outcomes";
export {
  getWalletMemberState,
  lockMembershipCycle,
  lockMembershipCycles,
  type WalletMemberState,
} from "./domain/wallet-member";
export type { SeatAuthority } from "./schema";
