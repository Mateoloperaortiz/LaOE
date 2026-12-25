import { getEnv } from "@/env";
import { getPreferences, listSubscriptionsFor } from "@/modules/comms";
import {
  type Actor,
  describeUserAgent,
  getOrCreateCalendarToken,
  hasPassword,
  hasRecentStepUp,
  listSessionsFor,
} from "@/modules/identity";
import {
  CONSENT_PURPOSES,
  canParticipate,
  formatBirthDate,
  getPersonRecord,
  getSocialVisible,
  listConsents,
  SELF_MANAGED_PURPOSES,
} from "@/modules/people";
import { getPrivacyPolicyState, requireConfig } from "@/modules/system";
import { t, tLabels, tList } from "@/shared/copy";
import { formatDate, formatDateTime } from "@/shared/lib/dates";
import { preferenceNames } from "./account-commands";
import { handoverScreen, trajectoryScreen } from "./account-history";
import {
  link,
  type MobileAction,
  type MobileField,
  type MobileRow,
  type MobileScreen,
  textRow,
} from "./model";
import { stepReturnKey } from "./step-return";

export { accountActions } from "./account-commands";

const base = "/app/ajustes";
const sections = [
  "mis-datos",
  "notificaciones",
  "calendario",
  "sesiones",
  "consentimientos",
  "privacidad",
] as const;
const labels = () => tLabels("T-133", sections);
function row(id: string, title: string, action: MobileAction, detail?: string): MobileRow {
  return { id, title, action, detail };
}
function select(name: string, label: string): MobileField {
  const [yes = "", no = ""] = tList("T-1058");
  return {
    name,
    label,
    type: "select",
    required: true,
    options: [
      { value: "true", label: yes },
      { value: "false", label: no },
    ],
  };
}
function passField(name: string, label: string): MobileField {
  return { name, label, type: "password", required: true };
}

export async function settingsScreen(actor: Actor): Promise<MobileScreen> {
  const names = labels();
  return {
    title: t("T-418"),
    subtitle: t("T-1633"),
    sections: [
      {
        id: "settings",
        rows: sections
          .filter((s) => s !== "calendario" || canParticipate(actor.membershipStatus))
          .map((s) => link(`${base}/${s}`, names[s] ?? "")),
      },
    ],
  };
}

async function dataScreen(actor: Actor): Promise<MobileScreen> {
  const who = await getPersonRecord(actor.personId);
  const save = t("T-253");
  const upload = row(
    "photo",
    t("T-403"),
    {
      id: "settings.photo",
      label: t("T-1620"),
      fields: [{ name: "assetId", type: "photo", label: t("T-1621"), required: true }],
    },
    t("T-408"),
  );
  const photo = [upload];
  if (who?.photoAssetId) {
    upload.image = `/api/media/${who.photoAssetId}?w=480`;
    upload.avatar = true;
    photo.push(row("remove", t("T-409"), { id: "settings.photo.remove", label: t("T-409") }));
  }
  return {
    title: labels()["mis-datos"] ?? "",
    sections: [
      { id: "photo", rows: photo },
      {
        id: "contact",
        title: t("T-1630"),
        rows: [
          textRow("email", t("T-406"), actor.email),
          row("contact", t("T-134"), {
            id: "contact",
            label: save,
            values: {
              phone: who?.phone ?? "",
              personalEmail: who?.personalEmail ?? "",
              cardUid: who?.cardUid ?? "",
            },
            fields: [
              { name: "phone", type: "text", label: t("T-404") },
              { name: "personalEmail", type: "text", label: t("T-405") },
              { name: "cardUid", type: "text", label: t("T-4100") },
            ],
          }),
        ],
      },
      {
        id: "record",
        title: t("T-2014"),
        rows: [
          textRow("info", t("T-2015")),
          textRow("type", t("T-2010"), who?.documentType ?? "—"),
          textRow("document", t("T-2011"), who?.documentNumber ?? "—"),
          textRow("epik", t("T-2012"), who?.epikId ?? "—"),
          textRow("birth", t("T-2013"), who?.birthDate ? formatBirthDate(who.birthDate) : "—"),
        ],
      },
    ],
  };
}

async function notificationScreen(actor: Actor): Promise<MobileScreen> {
  const [devices, prefs, social] = await Promise.all([
    listSubscriptionsFor(actor.personId),
    getPreferences(actor.personId),
    getSocialVisible(actor.personId),
  ]);
  const [
    pushAnnouncements = "",
    pushPoints = "",
    pushReminders = "",
    emailCampaigns = "",
    pushWordle = "",
  ] = tList("T-1080");
  const names = {
    pushAnnouncements,
    pushPoints,
    pushReminders,
    emailCampaigns,
    pushWordle,
    pushGamerStreak: t("T-3451"),
  };
  const fields = preferenceNames.map((key) => select(key, names[key]));
  const [dev = "", since = "", last = ""] = tList("T-1076");
  const [community = "", visible = "", explanation = "", save = ""] = tList("T-4965");
  const choices = tList("T-1058");
  return {
    title: labels().notificaciones ?? "",
    subtitle: t("T-1063"),
    sections: [
      {
        id: "native-push",
        title: t("T-1074"),
        rows: [],
      },
      {
        id: "devices",
        title: t("T-1074"),
        rows: devices.length
          ? devices.map((device) => {
              const desc = describeUserAgent(device.userAgent);
              return row(
                device.id,
                [desc.browser, desc.os].filter(Boolean).join(" en ") || dev,
                { id: "settings.device.remove", label: t("T-1077"), values: { id: device.id } },
                since +
                  " · " +
                  formatDate(device.createdAt) +
                  "\n" +
                  last +
                  " · " +
                  formatDateTime(device.lastSeenAt),
              );
            })
          : [textRow("empty", t("T-1075"))],
      },
      {
        id: "preferences",
        title: t("T-1079"),
        rows: [
          ...preferenceNames.map((name) =>
            textRow(name, names[name], choices[prefs[name] ? 0 : 1]),
          ),
          row("edit", t("T-253"), {
            id: "settings.preferences",
            label: t("T-253"),
            fields,
            values: Object.fromEntries(preferenceNames.map((k) => [k, String(prefs[k])])),
          }),
        ],
      },
      {
        id: "community",
        title: community,
        rows: [
          row(
            "visible",
            visible,
            {
              id: "settings.social",
              label: save,
              values: { visible: String(social) },
              fields: [select("visible", visible)],
            },
            explanation,
          ),
        ],
      },
    ],
  };
}

async function sessionsScreen(actor: Actor): Promise<MobileScreen> {
  const [list, has] = await Promise.all([
    listSessionsFor(actor.personId),
    hasPassword(actor.personId),
  ]);
  const fields = [
    ...(has ? [passField("current", t("T-2114"))] : []),
    passField("password", t("T-2103")),
    passField("confirmation", t("T-2104")),
  ];
  const title = t(has ? "T-2113" : "T-2112");
  const pwd =
    has || hasRecentStepUp(actor)
      ? row("password", title, { id: "settings.password", label: t("T-253"), fields }, t("T-2105"))
      : link(`${base}/verificar?volver=sesiones`, title, t("T-2117"));
  const rows = list.map((s) => {
    const ua = describeUserAgent(s.userAgent);
    return {
      id: s.id,
      title: [ua.browser, ua.os].filter(Boolean).join(" en ") || t("T-234"),
      detail: formatDateTime(s.lastSeenAt),
      meta: s.id === actor.sessionId ? t("T-232") : undefined,
    } as MobileRow;
  });
  if (list.length > 1)
    rows.push(row("closeOthers", t("T-137"), { id: "settings.sessions.close", label: t("T-137") }));
  return {
    title: labels().sesiones ?? "",
    sections: [
      { id: "password", rows: [pwd] },
      { id: "sessions", title: t("T-234"), rows },
    ],
  };
}

function stepScreen(url: URL): MobileScreen {
  const volver = stepReturnKey(url.searchParams.get("volver"));
  const code = url.searchParams.get("codigo") === "1";
  return {
    title: t("T-2141"),
    subtitle: t(code ? "T-055" : "T-2117"),
    sections: [
      {
        id: "verify",
        rows: code
          ? [
              row("code", t("T-238"), {
                id: "settings.step.code",
                label: t("T-046"),
                values: { volver },
                fields: [{ name: "code", label: t("T-238"), type: "text", required: true }],
              }),
              link(`${base}/verificar?volver=${volver}`, t("T-2133")),
            ]
          : [
              row("password", t("T-2094"), {
                id: "settings.step.password",
                label: t("T-2095"),
                values: { volver },
                fields: [passField("stepUpPassword", t("T-2094"))],
              }),
              row("send", t("T-2099"), {
                id: "settings.step.request",
                label: t("T-043"),
                values: { volver },
              }),
            ],
      },
    ],
  };
}

async function privacyScreen(actor: Actor, url: URL): Promise<MobileScreen> {
  const [who, days] = await Promise.all([
    getPersonRecord(actor.personId),
    requireConfig("privacy.deletionDays"),
  ]);
  const confirm = url.searchParams.get("confirmar") === "1";
  const privacy = `${base}/privacidad`;
  const deletion = who?.deletionRequestedAt
    ? [textRow("requested", t("T-416", { fecha: formatDate(who.deletionRequestedAt), n: days }))]
    : confirm
      ? [
          row("confirm", t("T-415"), {
            id: "settings.deletion",
            label: t("T-417"),
            values: { confirmed: "1" },
          }),
          link(privacy, t("T-254")),
        ]
      : [link(`${privacy}?confirmar=1`, t("T-136"))];
  return {
    title: labels().privacidad ?? "",
    sections: [
      { id: "policy", rows: [link("/privacidad", t("T-865"))] },
      {
        id: "rights",
        rows: [
          link(hasRecentStepUp(actor) ? "/api/mis-datos" : `${base}/verificar`, t("T-135")),
          ...deletion,
        ],
      },
    ],
  };
}

async function consentScreen(actor: Actor): Promise<MobileScreen> {
  const [states, policy] = await Promise.all([
    listConsents(actor.personId),
    getPrivacyPolicyState(),
  ]);
  const [grant = "", revoke = ""] = tList("T-413");
  const names = tLabels("T-516", CONSENT_PURPOSES);
  const purposes = {
    MEMBERSHIP: "T-150",
    COMMUNICATIONS: "T-151",
    DIRECTORY_PHOTO: "T-152",
    MEMORIAL: "T-153",
  } as const;
  const rows: MobileRow[] = [];
  if (!policy.ready) rows.push(link("/privacidad", t("T-865"), t("T-1178")));
  for (const state of states) {
    const key = state.purpose;
    if (key === "DATA_PROCESSING" || !SELF_MANAGED_PURPOSES.includes(key)) continue;
    const value = policy.version ?? "—";
    const label = state.live ? revoke : grant;
    rows.push({
      id: key,
      title: names[key] ?? key,
      detail: t(purposes[key], { v: value, versión: value }),
      meta: state.live
        ? t("T-411", { fecha: formatDate(state.live.acceptedAt), v: state.live.policyVersion })
        : t("T-412"),
      action:
        key !== "MEMBERSHIP" && (state.live || policy.ready)
          ? {
              id: "settings.consent",
              label,
              values: { purpose: key, intent: state.live ? "revoke" : "grant", version: value },
            }
          : undefined,
    });
    if (key === "MEMBERSHIP") rows.push(link(`${base}/privacidad`, t("T-414")));
  }
  return { title: labels().consentimientos ?? "", sections: [{ id: "consents", rows }] };
}

async function calendarScreen(actor: Actor): Promise<MobileScreen | null> {
  if (!canParticipate(actor.membershipStatus)) return null;
  const token = await getOrCreateCalendarToken(actor.personId);
  const path = `/api/ics/mi-agenda.ics?t=${encodeURIComponent(token)}`;
  const url = new URL(path, getEnv().APP_URL);
  return {
    title: labels().calendario ?? "",
    subtitle: t("T-1084"),
    sections: [
      {
        id: "calendar",
        rows: [
          textRow("url", t("T-1085"), url.href),
          link(path, t("T-1088")),
          row(
            "rotate",
            t("T-1089"),
            { id: "settings.calendar.rotate", label: t("T-1089") },
            t("T-1091"),
          ),
        ],
      },
    ],
  };
}

export async function resolveAccountScreen(actor: Actor, url: URL): Promise<MobileScreen | null> {
  switch (url.pathname) {
    case base:
      return settingsScreen(actor);
    case "/app/ajustes/mis-datos":
      return dataScreen(actor);
    case "/app/ajustes/notificaciones":
      return notificationScreen(actor);
    case "/app/ajustes/calendario":
      return calendarScreen(actor);
    case "/app/ajustes/sesiones":
      return sessionsScreen(actor);
    case "/app/ajustes/consentimientos":
      return consentScreen(actor);
    case "/app/ajustes/privacidad":
      return privacyScreen(actor, url);
    case "/app/ajustes/verificar":
      return stepScreen(url);
    case "/app/yo/trayectoria":
      return trajectoryScreen(actor);
    case "/app/yo/empalme":
      return handoverScreen(actor);
    default:
      return null;
  }
}
