// API pública del módulo crm.

export {
  type BoardColumn,
  type CardView,
  getBoard,
  getCard,
  listCardsByOrganization,
  listCardsByPerson,
} from "./domain/boards";
export {
  brandFormFor,
  canAccessBrandCommitments,
  createBrandCommitmentAs,
  getBrandCommitment,
  listBrandCommitments,
  updateBrandCommitmentAs,
} from "./domain/brand-commitments";
export {
  applyToCallAs,
  type CallEntryView,
  type CallListRow,
  callEntryMessage,
  decideEntryAs,
  getCall,
  listCallEntries,
  listMyEntries,
  listOpenCalls,
  setCallStatusAs,
} from "./domain/calls";
export {
  CALL_ENTRY_STATUSES,
  CALL_SELECTIONS,
} from "./domain/calls-pure";
export {
  addCardNoteAs,
  admitFromCardAs,
  cardInputSchema,
  cardTaskInputSchema,
  cardUpdateSchema,
  createCardAs,
  createCardTaskAs,
  moveCardAs,
  updateCardAs,
} from "./domain/cards";
export {
  addNoteAs,
  addOrganizationNoteAs,
  completePersonTaskAs,
  createTaskAs,
  editNoteAs,
  markOnboardingStepAs,
} from "./domain/commands";
export {
  getPublicCredential,
  listTrajectory,
  publishCredentialAs,
  revokeCredentialAs,
} from "./domain/credentials";
export { linkedInAddUrl } from "./domain/credentials-pure";
export { dashboardForAdmin } from "./domain/dashboard";
export { type ExcuseState, listExcuseStates } from "./domain/excuse-states";
export {
  addUnitContactAs,
  createUnitAs,
  listInstitutionalDirectory,
  saveDirectoryEntryAs,
} from "./domain/institutional-directory";
export {
  type InteractionView,
  latestContact,
  listInteractions,
  listOrganizationInteractions,
  type TimelineFilter,
} from "./domain/interactions";
export {
  getOnboarding,
  recordOnboardingEvidence,
} from "./domain/onboarding";
export { listOpenOpportunitiesFor, OPPORTUNITY_KINDS } from "./domain/opportunities";
export {
  addContactAs,
  type ContactView,
  createExternalContactAs,
  createOrganizationAs,
  externalContactSchema,
  getOrganization,
  listContacts,
  listOrganizationOptions,
  listOrganizationsOfPerson,
  listOrganizationTagIds,
  ORGANIZATION_KINDS,
  type OrganizationListRow,
  removeContactAs,
  searchOrganizations,
  setOrganizationTagsAs,
  setPrimaryContactAs,
  updateOrganizationAs,
} from "./domain/organizations";
export { collectOwnCrmData } from "./domain/own-data";
export {
  deleteStageAs,
  getPipeline,
  listAdmissionPipelineIds,
  listPipelineOptions,
  listStages,
  moveStageAs,
  type PipelineListRow,
  saveStageAs,
  stageInputSchema,
} from "./domain/pipelines";
export {
  daysInStage,
  PIPELINE_KINDS,
  templateStages,
} from "./domain/pipelines-pure";
export {
  grantRecognitionAs,
  listCommitteeRecognitions,
  listRecognitionsByPeople,
  listRecognitionsFor,
  MONTHS,
  monthName,
  OE_AWARDS,
  type RecognitionView,
  recognitionInputSchema,
} from "./domain/recognitions";
export {
  countPendingRequests,
  findRequest,
  getRequest,
  listPendingExcusesForCommittee,
  listRequests,
  listRequestsByPerson,
  type RequestView,
  requestKindLabel,
  requestStatusLabel,
} from "./domain/request-reads";
export {
  createRequestAs,
  decideExcuseForCommitteeAs,
  decideRequestAs,
  excuseDeadline,
  withdrawRequestAs,
} from "./domain/requests";
export {
  EXCUSE_CAUSES,
  REQUEST_KINDS,
  REQUEST_PAYLOAD_SCHEMAS,
  REQUEST_STATUSES_AND_ALL,
  type RequestKind,
} from "./domain/requests-pure";
export {
  countOpenTasksFor,
  listTasks,
  type TaskRow,
  taskInputSchema,
} from "./domain/tasks";
export type { InteractionKind } from "./schema";
export { BRAND_STATUSES, BRAND_UPDATES } from "./schema";
