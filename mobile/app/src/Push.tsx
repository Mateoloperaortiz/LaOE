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
const endpoint = "/api/mobile/push";
async function tokenBody() {
  const notifications = await import("expo-notifications");
  return { platform, token: (await notifications.getDevicePushTokenAsync()).data as string };
}
async function ensureChannel() {
  if (platform === "android") {
    const notifications = await import("expo-notifications");
    await notifications.setNotificationChannelAsync("mi-oe", {
      name: t("T-1074"),
      importance: notifications.AndroidImportance.DEFAULT,
    });
  }
}

export function useNativePush(enabled: boolean, receive: (path: string) => void) {
  useEffect(() => {
    if (!enabled || !compiled) return;
    let alive = true;
    let remove: (() => void) | undefined;
    (async () => {
      const notifications = await import("expo-notifications");
      if (!alive) return;
      const open = (response: import("expo-notifications").NotificationResponse | null) => {
        const path = notificationRoute(response?.notification.request.content.data?.path, origin);
        if (path) {
          receive(path);
          notifications.clearLastNotificationResponse();
        }
      };
      const responseSubscription = notifications.addNotificationResponseReceivedListener(open);
      remove = () => responseSubscription.remove();
      open(notifications.getLastNotificationResponse());
      const tokenSubscription = notifications.addPushTokenListener(async (token) => {
        try {
          const status = await request<Status>(endpoint);
          if (alive && status[platform] && status.registered)
            await request(endpoint, { method: "POST", body: { platform, token: token.data } });
        } catch {}
      });
      remove = () => {
        responseSubscription.remove();
        tokenSubscription.remove();
      };
      const status = await request<Status>(endpoint);
      if (!alive || !status[platform] || !status.registered) return;
      if ((await notifications.getPermissionsAsync()).granted) {
        await ensureChannel();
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
    const controller = new AbortController();
    request<Status>(endpoint, { signal: controller.signal })
      .then(setStatus)
      .catch(() => {
        if (!controller.signal.aborted) setMessage(t("T-1109"));
      });
    return () => controller.abort();
  }, []);
  async function change() {
    if (!status || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const notifications = await import("expo-notifications");
      if (!status.registered) {
        await ensureChannel();
        if (!(await notifications.requestPermissionsAsync()).granted) {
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
  if (!compiled || (status && !status[platform]))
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
