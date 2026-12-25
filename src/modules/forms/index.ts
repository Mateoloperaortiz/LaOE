// API pública del módulo forms (ADR-013, ADR-037).
export {
  createForm,
  type FormView,
  findOpenProspectForm,
  findOpenPublicFormForPipelines,
  findOpenRegistrationForm,
  getForm,
  getFormsByIds,
  getFormView,
  getPublicForm,
  listFormOptions,
  listSurveyFormOptions,
  recentSubmissionCounts,
  setFormActions,
  setFormActionsAs,
  setFormFields,
  setFormFieldsAs,
} from "./domain/forms";
export { collectOwnFormsData } from "./domain/own-data";
export {
  answersFromFormData,
  FIELD_TYPES,
  FORM_SLUG,
  type FormField,
  HONEYPOT_FIELD,
  parseFields,
  validateAnswers,
} from "./domain/pure";
export {
  countRegistrationsByEdition,
  isRegistered,
  listRegistrationsByPerson,
} from "./domain/registrations";
export {
  createSubmission,
  getSubmission,
  getSubmissionsByIds,
  listSubmissions,
  listSubmissionsByPerson,
  REJECTION_COPY,
  type SubmissionListRow,
  submitFormAs,
} from "./domain/submissions";
export { checkInTicketAs, getTicket, ticketCounts } from "./domain/tickets";
