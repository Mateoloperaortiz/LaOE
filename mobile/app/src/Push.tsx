import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { origin, request } from "./api";
import { t } from "./copy";
import { notificationRoute } from "./routes";
import { Button, ErrorText, Label } from "./theme";

type Status = { ios: boolean; android: boolean; registered: boolean };
const platform = Platform.OS === "ios" ? "ios" : "android";
const compiled = Constants.executionEnvironment !== "storeClient";
const supported = compiled && (Platform.OS === "android" || Platform.OS === "ios");
const endpoint = "/api/mobile/push";
async function tokenBody() {
  const api = await import("expo-notifications");
  return { platform, token: (await api.getDevicePushTokenAsync()).data as string };
}
async function channel() {
  if (platform === "android") {
    const n = await import("expo-notifications");
    await n.setNotificationChannelAsync("mi-oe", {
      name: t("T-1074"),
      importance: n.AndroidImportance.DEFAULT,
    });
  }
}

export function useNativePush(enabled: boolean, receive: (path: string) => void) {
  useEffect(() => {
    if (!enabled || !compiled) return;
    let alive = true;
    let remove: (() => void) | undefined;
    (async () => {
      const api = await import("expo-notifications");
      if (!alive) return;
      const open = (response: import("expo-notifications").NotificationResponse | null) => {
        const path = notificationRoute(response?.notification.request.content.data?.path, origin);
        if (path) {
          receive(path);
          api.clearLastNotificationResponse();
        }
      };
      const response = api.addNotificationResponseReceivedListener(open);
      remove = () => response.remove();
      open(api.getLastNotificationResponse());
      if (!supported) return;
      const update = api.addPushTokenListener(async (token) => {
        try {
          const status = await request<Status>(endpoint);
          if (alive && status[platform] && status.registered)
            await request(endpoint, { method: "POST", body: { platform, token: token.data } });
        } catch {}
      });
      remove = () => {
        response.remove();
        update.remove();
      };
      const status = await request<Status>(endpoint);
      if (!alive || !status[platform] || !status.registered) return;
      if ((await api.getPermissionsAsync()).granted) {
        await channel();
        const body = await tokenBody();
        if (alive) await request(endpoint, { method: "POST", body });
      }
    })().catch(() => {});
    return () => {
      alive = false;
      remove?.();
    };
  }, [enabled, receive]);
}
export function NativePush() {
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    request<Status>(endpoint, { signal: ctrl.signal })
      .then(setStatus)
      .catch(() => {
        if (!ctrl.signal.aborted) setMessage(t("T-1109"));
      });
    return () => ctrl.abort();
  }, []);
  async function change() {
    if (!status || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const api = await import("expo-notifications");
      if (!status.registered) {
        await channel();
        if (!(await api.requestPermissionsAsync()).granted) {
          setMessage(t("T-1067"));
          return;
        }
      }
      const body = await tokenBody();
      await request(endpoint, { method: status.registered ? "DELETE" : "POST", body });
      setStatus({ ...status, registered: !status.registered });
    } catch {
      setMessage(t("T-1109"));
    } finally {
      setBusy(false);
    }
  }
  if (!supported || (status && !status[platform]))
    return <Label kind="secondary">{t("T-1069")}</Label>;
  return (
    <View style={{ gap: 8 }}>
      <ErrorText text={message} />
      {status?.registered && <Label kind="secondary">{t("T-1065")}</Label>}
      <Button
        disabled={!status}
        busy={busy}
        label={t(status?.registered ? "T-1066" : "T-1064")}
        onPress={change}
      />
    </View>
  );
}
