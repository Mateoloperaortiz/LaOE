import { getEnv } from "@/env";
import type { getPreferences } from "@/modules/comms";
import { NotificationsPanel } from "@/modules/comms/components/NotificationsPanel";
import { t, tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
import { DoneNotice } from "@/shared/ui/Notice";
import { socialVisibilityAction } from "../actions";
import { SettingsFormBody } from "../SettingsFormBody";
import { PreferencesForm } from "../SettingsForms";
import { type Device, Devices } from "./Devices";

type Preferences = Awaited<ReturnType<typeof getPreferences>>;

export function Notifications({
  devices,
  preferences,
  socialVisible,
  saved,
}: {
  devices: Device[];
  preferences: Preferences;
  socialVisible: boolean;
  saved: string;
}) {
  return (
    <>
      <p className="max-w-prose">{t("T-1063")}</p>
      <NotificationsPanel
        vapidPublicKey={getEnv().VAPID_PUBLIC_KEY ?? null}
        serverEndpointsKey={devices.map((item) => item.endpoint).join("\n")}
        labels={{
          enable: t("T-1064"),
          disable: t("T-1066"),
          enabled: t("T-1065"),
          enabledNow: t("T-1108"),
          blocked: t("T-1067"),
          unsupported: t("T-1068"),
          notConfigured: t("T-1069"),
          iosInstall: t("T-1070"),
          install: t("T-1071"),
          installed: t("T-1072"),
          installHint: t("T-1073"),
          failed: t("T-1109"),
        }}
      />
      <h3 className="text-display-md">{t("T-1074")}</h3>
      <Devices devices={devices} />
      <DoneNotice look="small">{saved === "dispositivo" ? t("T-1110") : null}</DoneNotice>
      <h3 className="text-display-md">{t("T-1079")}</h3>
      <PreferencesForm items={preferenceItems(preferences)} />
      <Community visible={socialVisible} saved={saved} />
    </>
  );
}

function preferenceItems(preferences: Preferences) {
  const [announcements, points, reminders, campaigns, wordle] = tList("T-1080");
  return [
    { name: "pushAnnouncements", label: announcements, checked: preferences.pushAnnouncements },
    { name: "pushPoints", label: points, checked: preferences.pushPoints },
    { name: "pushReminders", label: reminders, checked: preferences.pushReminders },
    // El Wordle va con los demás push; las campañas, que son correo, cierran la lista (ADR-074).
    { name: "pushWordle", label: wordle, checked: preferences.pushWordle },
    {
      name: "pushGamerStreak",
      label: t("T-3451"),
      description: t("T-3452"),
      checked: preferences.pushGamerStreak,
    },
    { name: "emailCampaigns", label: campaigns, checked: preferences.emailCampaigns },
  ];
}

function Community({ visible, saved }: { visible: boolean; saved: string }) {
  const [title, option, help, save] = tList("T-4965");
  const [shown, hidden] = tList("T-4966");
  return (
    <div id="comunidad" tabIndex={-1} className="flex flex-col gap-4">
      <h3 className="text-display-md">{title}</h3>
      <p className="max-w-prose text-sm text-tinta-suave">{help}</p>
      <ActionForm action={socialVisibilityAction} className="flex flex-col items-start gap-3">
        <SettingsFormBody>
          <label className="flex items-center gap-3 font-semibold">
            <input type="checkbox" name="socialVisible" defaultChecked={visible} />
            {option}
          </label>
          <button type="submit" className="boton-secundario text-sm">
            {save}
          </button>
          <DoneNotice look="small">
            {saved === "comunidad-on" ? shown : saved === "comunidad-off" ? hidden : null}
          </DoneNotice>
        </SettingsFormBody>
      </ActionForm>
    </div>
  );
}
