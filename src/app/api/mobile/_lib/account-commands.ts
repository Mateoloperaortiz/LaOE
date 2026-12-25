import { z } from "zod";
import { actorContext, sessionActorContext } from "@/app/_lib/actor";
import { cuidSchema } from "@/app/_lib/form";
import { removeSubscriptionAs, updatePreferencesAs } from "@/modules/comms";
import {
  closeOtherSessions,
  hasPassword,
  hasRecentStepUp,
  requestOtp,
  rotateCalendarTokenAs,
  rotateCarnetTokenAs,
  setOwnPassword,
  verifyStepUp,
  verifyStepUpPassword,
} from "@/modules/identity";
import {
  canParticipate,
  getPersonRecord,
  recordConsentAs,
  requestDeletionAs,
  revokeConsentAs,
  setOwnPhotoAs,
  setSocialVisibleAs,
} from "@/modules/people";
import { getPrivacyPolicyState, PrivacyPolicyPendingError } from "@/modules/system";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";
import { historyActions } from "./account-history";
import { commandAt, denied, invalid } from "./commands";
import type { MobileCommand } from "./model";
import { stepDestination, stepReturnKey } from "./step-return";

const base = "/app/ajustes";
const sessions = `${base}/sesiones`;
const privacy = `${base}/privacidad`;
const verify = `${base}/verificar`;
const notifications = `${base}/notificaciones`;
const consent = `${base}/consentimientos`;
const data = `${base}/mis-datos`;
const calendar = `${base}/calendario`;
const optionalPurpose = z.enum(["COMMUNICATIONS", "DIRECTORY_PHOTO", "MEMORIAL"]);
export const preferenceNames = [
  "pushAnnouncements",
  "pushPoints",
  "pushReminders",
  "emailCampaigns",
  "pushWordle",
  "pushGamerStreak",
] as const;
function checked(value: string | undefined) {
  if (value !== "true" && value !== "false") throw invalid();
  return value === "true";
}

export const accountActions: Record<string, MobileCommand> = {
  ...historyActions,
  "wallet.rotate": {
    path: "/app/carnet",
    async run(actor, v) {
      if (v.confirm !== "on") throw invalid();
      await rotateCarnetTokenAs(await sessionActorContext(actor));
      return "/app/carnet?guardado=carnet";
    },
  },
  "settings.sessions.close": {
    path: sessions,
    async run(actor) {
      await closeOtherSessions(actor);
      return sessions;
    },
  },
  "settings.password": {
    path: sessions,
    async run(actor, v) {
      const exists = await hasPassword(actor.personId);
      if (!exists && !hasRecentStepUp(actor)) return `${verify}?volver=sesiones`;
      if (!v.password) throw invalid();
      if (v.password !== v.confirmation) throw new DomainError(t("T-2109"));
      const who = await getPersonRecord(actor.personId);
      const { ip } = await actorContext(actor);
      const result = await setOwnPassword({
        personId: actor.personId,
        email: actor.email,
        names: [who?.firstName ?? "", who?.lastName ?? ""],
        current: v.current ?? "",
        password: v.password,
        keepSessionId: actor.sessionId,
        ip,
      });
      if (!result.ok) {
        if (result.reason === "LOCKED") throw new DomainError(t("T-2097"));
        if (result.reason === "CURRENT") throw new DomainError(t("T-2115"));
        throw new DomainError(t(result.problem === "SHORT" ? "T-2108" : "T-2110"));
      }
      return sessions;
    },
  },
  "settings.step.password": {
    path: verify,
    async run(actor, v) {
      if (!v.stepUpPassword) throw invalid();
      const { ip } = await actorContext(actor);
      const result = await verifyStepUpPassword({
        password: v.stepUpPassword,
        personId: actor.personId,
        sessionId: actor.sessionId,
        ip,
      });
      if (!result.ok) throw new DomainError(t(result.reason === "LOCKED" ? "T-2097" : "T-2118"));
      return stepDestination(v.volver);
    },
  },
  "settings.step.request": {
    path: verify,
    async run(actor, v) {
      const { ip } = await actorContext(actor);
      await requestOtp({ email: actor.email, ip, purpose: "STEP_UP" });
      return `${verify}?codigo=1&volver=${stepReturnKey(v.volver)}`;
    },
  },
  "settings.step.code": {
    path: verify,
    async run(actor, v) {
      if (!v.code || !/^\d{6}$/.test(v.code)) throw new DomainError(t("T-048"));
      const result = await verifyStepUp({
        email: actor.email,
        code: v.code,
        sessionId: actor.sessionId,
      });
      if (!result.ok)
        throw new DomainError(
          result.reason === "INVALID"
            ? t("T-049", { n: result.attemptsLeft })
            : t(result.reason === "LOCKED" ? "T-050" : "T-048"),
        );
      return stepDestination(v.volver);
    },
  },
  "settings.photo": commandAt(data, async (who, v) => {
    const assetId = cuidSchema.safeParse(v.assetId);
    if (!assetId.success) throw invalid();
    await setOwnPhotoAs(who, assetId.data);
  }),
  "settings.photo.remove": commandAt(data, (who) => setOwnPhotoAs(who, null)),
  "settings.device.remove": commandAt(notifications, async (who, v) => {
    const id = cuidSchema.safeParse(v.id);
    if (!id.success) throw invalid();
    await removeSubscriptionAs(who, { id: id.data });
  }),
  "settings.preferences": commandAt(notifications, (who, v) =>
    updatePreferencesAs(who, {
      pushAnnouncements: checked(v.pushAnnouncements),
      pushPoints: checked(v.pushPoints),
      pushReminders: checked(v.pushReminders),
      emailCampaigns: checked(v.emailCampaigns),
      pushWordle: checked(v.pushWordle),
      pushGamerStreak: checked(v.pushGamerStreak),
    }),
  ),
  "settings.social": commandAt(notifications, (who, v) =>
    setSocialVisibleAs(who, checked(v.visible)),
  ),
  "settings.calendar.rotate": commandAt(calendar, async (who, _, actor) => {
    if (!canParticipate(actor.membershipStatus)) throw denied();
    await rotateCalendarTokenAs(who);
  }),
  "settings.consent": commandAt(consent, async (who, v, actor) => {
    const parsed = optionalPurpose.safeParse(v.purpose);
    if (!parsed.success || (v.intent !== "grant" && v.intent !== "revoke")) throw invalid();
    if (v.intent === "grant") {
      const policy = await getPrivacyPolicyState();
      if (!policy.ready || policy.version !== v.version) throw new DomainError(t("T-1178"));
      try {
        await recordConsentAs(who, actor.personId, parsed.data, "SELF");
      } catch (e) {
        if (e instanceof PrivacyPolicyPendingError) throw new DomainError(t("T-1178"));
        throw e;
      }
    } else await revokeConsentAs(who, actor.personId, parsed.data);
  }),
  "settings.deletion": commandAt(privacy, async (who, v) => {
    if (v.confirmed !== "1") throw invalid();
    await requestDeletionAs(who);
  }),
};
