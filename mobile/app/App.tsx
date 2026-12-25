import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, useColorScheme, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AccessLayout } from "./src/AccessLayout";
import { Activation } from "./src/Activation";
import {
  ApiError,
  errorMessage,
  hasSession,
  type Member,
  onSessionExpired,
  origin,
  request,
} from "./src/api";
import { t } from "./src/copy";
import { Login } from "./src/Login";
import { useLoanReminderSession } from "./src/logistics/loanReminders";
import { MemberApp } from "./src/MemberApp";
import { useNativePush } from "./src/Push";
import { verifiedDestination } from "./src/routes";
import { useSportsSession } from "./src/sports/feed";
import { isTabletDevice } from "./src/tabletDevice";
import { Background, Button, ErrorText, ThemeOverride, useColors } from "./src/theme";

function House({ toggleTheme }: { toggleTheme: () => void }) {
  const [member, setMember] = useState<Member | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activation, setActivation] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const consumed = useCallback(() => setPending(null), []);
  const expired = useCallback(() => {
    setMember(null);
    setError(null);
  }, []);
  useNativePush(!!member?.hasConsent, setPending);
  const account =
    busy || error
      ? undefined
      : member?.access === "MEMBER" && member.hasConsent
        ? member.personId
        : null;
  useLoanReminderSession(account);
  const syncSports = useSportsSession(account);
  const refresh = useCallback(async () => {
    const data = await request<Member>("/api/mobile/session");
    setMember(data);
  }, []);
  const restore = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (await hasSession()) await refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) expired();
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [refresh, expired]);
  useEffect(() => {
    void restore();
    return onSessionExpired(expired);
  }, [restore, expired]);
  const accept = useCallback((url: string | null | undefined) => {
    const target = url && verifiedDestination(url, origin);
    if (!target) return false;
    if (target.kind === "activation") {
      setPending(null);
      setActivation(target.value);
    } else setPending(target.value);
    return true;
  }, []);
  useEffect(() => {
    void Linking.getInitialURL().then(accept);
    const sub = Linking.addEventListener("url", ({ url }) => accept(url));
    return () => sub.remove();
  }, [accept]);
  if (busy || error) return <Opening busy={busy} error={error} retry={restore} />;
  if (activation)
    return (
      <Activation
        key={activation}
        token={activation}
        onCancel={() => setActivation(null)}
        onSignedIn={async () => {
          await refresh();
          setActivation(null);
        }}
      />
    );
  if (!member)
    return (
      <Login
        onSignedIn={refresh}
        acceptLink={(url) => verifiedDestination(url, origin)?.kind === "activation" && accept(url)}
      />
    );
  return (
    <MemberApp
      syncSports={syncSports}
      key={member.email + "-" + member.hasConsent}
      member={member}
      refreshMember={refresh}
      expired={expired}
      toggleTheme={toggleTheme}
      pending={pending}
      consumed={consumed}
    />
  );
}

/** Mientras se recupera la sesión guardada, o si la casa no responde. */
function Opening({
  busy,
  error,
  retry,
}: {
  busy: boolean;
  error: string | null;
  retry: () => void;
}) {
  const c = useColors();
  const failure = (
    <>
      <ErrorText text={error} />
      <Button onPress={retry} label={t("T-245")} />
    </>
  );
  if (isTabletDevice)
    return (
      <AccessLayout title={t(busy ? "T-3020" : "T-040")}>
        {busy ? <ActivityIndicator accessibilityLabel={t("T-3020")} color={c.action} /> : failure}
      </AccessLayout>
    );
  return (
    <Background>
      {busy ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <ActivityIndicator color={c.action} />
        </View>
      ) : (
        <SafeAreaView style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12 }}>
          {failure}
        </SafeAreaView>
      )}
    </Background>
  );
}
function Themed() {
  const [mode, setMode] = useState<"light" | "dark" | null>(null);
  const appearance = useColorScheme() ?? "light";
  const active = mode ?? (appearance === "dark" ? "dark" : "light");
  useEffect(() => {
    AsyncStorage.getItem("oe.appearance")
      .then((v) => {
        if (v === "light" || v === "dark") setMode(v);
      })
      .catch(() => {});
  }, []);
  const toggle = () => {
    const next = active === "dark" ? "light" : "dark";
    setMode(next);
    void AsyncStorage.setItem("oe.appearance", next).catch(() => {});
  };
  return (
    <ThemeOverride.Provider value={active}>
      <StatusBar style={active === "dark" ? "light" : "dark"} />
      <House toggleTheme={toggle} />
    </ThemeOverride.Provider>
  );
}
export default function App() {
  const [fonts, error] = useFonts({
    Jakarta: require("./assets/jakarta-regular.ttf"),
    Jakarta600: require("./assets/jakarta-semibold.ttf"),
    Sofia: require("./assets/sofia-black.ttf"),
    SofiaNumeral: require("./assets/sofia-numerals.ttf"),
  });
  return (
    <SafeAreaProvider>
      {fonts || error ? <Themed /> : <ActivityIndicator style={{ flex: 1 }} />}
    </SafeAreaProvider>
  );
}
