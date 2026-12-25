// API pública del módulo identity.
export { getActor } from "./current";
export { codeDenialText, passwordProblemText } from "./denial-copy";
export {
  ACCESS_GRANT_KINDS,
  type AccessGrantKind,
  consumeAccessGrant,
  issueAccessGrantAs,
  resolveAccessGrant,
} from "./domain/access-grant";
export type { Actor, ActorPermission } from "./domain/actor";
export { alumniMayOpen } from "./domain/alumni-routes";
export {
  getOrCreateCalendarToken,
  resolveCalendarToken,
  rotateCalendarTokenAs,
} from "./domain/calendar-token";
export { issueCarnet, readCarnet } from "./domain/carnet";
export {
  type CarnetMetadata,
  getCarnetCredential,
  getCarnetMetadata,
  getOrCreateCarnetCredential,
  rotateCarnetTokenAs,
} from "./domain/carnet-token";
export { ForbiddenError } from "./domain/errors";
export {
  assertBoard,
  hasPermission,
  hasRecentStepUp,
  operatesAsAdmin,
} from "./domain/guards";
export { requestOtp, verifyOtp, verifyStepUp } from "./domain/otp";
export { collectOwnIdentityData } from "./domain/own-data";
export {
  hasPassword,
  listPeopleWithPassword,
  setOwnPassword,
  signInWithPassword,
  verifyStepUpPassword,
} from "./domain/password";
export {
  grantPermission,
  grantPermissionAs,
  listPermissions,
  PERMISSION_CODES,
  revokePermission,
} from "./domain/permissions";
export { describeUserAgent, safeNextPath } from "./domain/pure";
export {
  closeOtherSessions,
  listPermissionsFor,
  listSessionsFor,
  resolveActor,
  resolveSportWidgetMember,
  signOut,
  sportWidgetToken,
} from "./domain/session";
export {
  loginUrl,
  requireActor,
  requireAdminActor,
  requireBoardActor,
  requireMemberActor,
  requireSignedIn,
  stepUpUrl,
} from "./require-actor";
export { closeCurrentSession, writeSessionCookie } from "./session-cookie";
export {
  initialCodeLoginState,
  initialLoginState,
  initialStepUpState,
} from "./sign-in-state";
