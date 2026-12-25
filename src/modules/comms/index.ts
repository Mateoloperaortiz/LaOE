// API pública del módulo comms (ADR-015, ADR-023, ADR-038).

export { processCampaignBatch, runCampaignTick, startDueCampaigns } from "./domain/campaign-batch";
export {
  cancelCampaignAs,
  createCampaignAs,
  estimateAudience,
  getCampaign,
  listActiveCampaigns,
  listRecipients,
  RECIPIENT_STATUSES,
  SKIP_REASONS,
  scheduleCampaignAs,
  updateCampaignAs,
} from "./domain/campaigns";
export {
  type CreativeApprovalView,
  creativeFileUrl,
  creativeRequestSchema,
  decideCreativeAs,
  listCreativeApprovals,
  prepareCreativeUpload,
  publishCreativeAs,
  requestCreativeAs,
} from "./domain/creative-approvals";
export {
  creativeMentoringFor,
  leaveCreativeFeedbackAs,
} from "./domain/creative-mentoring";
export {
  countUnreadInbox,
  INBOX_FILTER_KEYS,
  type InboxFilter,
  kindFilter,
  listInbox,
  markInboxRead,
  openInboxItem,
} from "./domain/inbox";
export {
  communicationsTrainingFor,
  recordMarketingCheckinAs,
  recordTrainingAs,
} from "./domain/marketing-training";
export { listMessagesFor, type MessageView } from "./domain/messages";
export {
  hasNativeDevice,
  nativeDeviceSchema,
  registerNativeDeviceAs,
  removeNativeDeviceAs,
} from "./domain/native-subscriptions";
export { deliverNotification, setPushSenderForTests } from "./domain/notify";
export { collectOwnCommsData } from "./domain/own-data";
export {
  getPreferences,
  type PreferencesView,
  unsubscribeByToken,
  unsubscribeTokenExists,
  unsubscribeTokenSchema,
  updatePreferencesAs,
} from "./domain/preferences";
export { DEFAULT_PREFERENCES, splitPush } from "./domain/pure";
export {
  type CampaignHold,
  type CampaignQuotaStatus,
  getCampaignBacklog,
  getCampaignQuotaStatus,
  liftCampaignQuotaCutAs,
  resetTransactionalReserveAs,
  setTransactionalReserveAs,
} from "./domain/quota";
export { sendTransactionalEmail, setMailTransportsForTests } from "./domain/send";
export {
  registerSportSurface,
  removeSportSurface,
  sportDeviceInput,
} from "./domain/sport-surfaces";
export {
  countSubscriptionsFor,
  listSubscriptionsFor,
  releaseSubscriptionOnSignOut,
  removeSubscriptionAs,
  SubscriptionTakenError,
  saveSubscriptionAs,
  subscriptionInputSchema,
  subscriptionSummaryFor,
} from "./domain/subscriptions";
export {
  createTemplate,
  getTemplate,
  previewTemplateFor,
  sendTemplateTestAs,
} from "./domain/templates";
export { wrapEmail } from "./domain/templates-pure";
