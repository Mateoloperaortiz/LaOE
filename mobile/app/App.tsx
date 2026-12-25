import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useIsFocused,
  useNavigationContainerRef,
} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Linking,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ApiError, hasSession, type Member, onSessionExpired, origin, request } from "./src/api";
import { t, tList } from "./src/copy";

const GameScreen = lazy(() =>
  import("./src/games/GameScreen").then((module) => ({ default: module.GameScreen })),
);

import { AccessLayout } from "./src/AccessLayout";
import { Activation } from "./src/Activation";
import type { IconName } from "./src/Icon";
import { Login } from "./src/Login";
import { useLoanReminderSession } from "./src/logistics/loanReminders";
import { MemberHeader, type Tab, TabBar } from "./src/MemberNavigation";
import { useNativePush } from "./src/Push";
import { localRoute, verifiedDestination } from "./src/routes";
import { ScreenView } from "./src/ScreenView";
import { useSportsSession } from "./src/sports/feed";
import { isTabletDevice } from "./src/tabletDevice";
import { desktopPageWidth, isTabletWindow, showsContextPane } from "./src/tabletLayout";

const SportsScreen = lazy(() =>
  import("./src/sports/SportsScreen").then((m) => ({ default: m.SportsScreen })),
);

import { Background, Button, ErrorText, ThemeOverride, useColors } from "./src/theme";

type StackParams = { Home: { path: string }; Detail: { path: string } };
const Stack = createNativeStackNavigator<StackParams>();
function tabsFor(access: Member["access"]): Tab[] {
  const alumni = access === "ALUMNI";
  const paths = alumni
    ? ["/app/egresados", "/app/oportunidades", "/app/padrinos", "/app/ajustes"]
    : ["/app", "/app/agenda", "/app/asistencia", "/app/juegos", "/app/yo"];
  const labels = tList(alumni ? "T-5008" : "T-5052");
  const icons: IconName[] = alumni
    ? ["UsersGroup", "Briefcase", "HeartHandshake", "User"]
    : ["Home", "CalendarEvent", "Qrcode", "DeviceGamepad2", "User"];
  return paths.map((path, i) => ({
    path,
    label: labels[i],
    icon: icons[i],
    central: !alumni && i === 2,
  }));
}
type NavigationActions = {
  refreshSidePane: () => void;
  syncSports: () => void;
  member: Member;
  open: (p: string) => void;
  refreshMember: () => Promise<void>;
  logout: () => Promise<void>;
  expired: () => void;
};
const Actions = createContext<NavigationActions | null>(null);
const gamePaths = ["wordle", "panal", "2048", "sudoku", "color"] as const;
function Destination({ route }: NativeStackScreenProps<StackParams, keyof StackParams>) {
  const { member, open, refreshMember, logout, expired, syncSports, refreshSidePane } =
    useContext(Actions)!;
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const tablet = isTabletWindow(width, height, isTabletDevice);
  const path = route.params.path;
  const sport = /^\/app\/deportes(?:\/([a-z0-9]{1,64}))?$/.exec(path);
  const game = gamePaths.find((g) => path === "/app/juegos/" + g);
  return (
    <Background enabled={!tablet}>
      {sport ? (
        <Suspense fallback={<ActivityIndicator accessibilityLabel={t("T-3020")} />}>
          <SportsScreen key={path} id={sport[1]} focused={focused} open={open} sync={syncSports} />
        </Suspense>
      ) : game ? (
        <Suspense fallback={<ActivityIndicator accessibilityLabel={t("T-3020")} />}>
          <GameScreen
            game={game}
            accountKey={member.email.toLowerCase()}
            onSessionExpired={expired}
          />
        </Suspense>
      ) : (
        <ScreenView
          key={path}
          focused={focused}
          onActionCommitted={refreshSidePane}
          path={path}
          open={open}
          afterConsent={refreshMember}
          signOut={logout}
        />
      )}
    </Background>
  );
}
function MemberApp({
  syncSports,
  member,
  refreshMember,
  expired,
  toggleTheme,
  pending,
  consumed,
}: {
  syncSports: () => void;
  member: Member;
  refreshMember: () => Promise<void>;
  expired: () => void;
  toggleTheme: () => void;
  pending: string | null;
  consumed: () => void;
}) {
  const c = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const tablet = isTabletWindow(width, height, isTabletDevice);
  const tabs = useMemo(() => tabsFor(member.access), [member.access]);
  const start = member.hasConsent ? tabs[0].path : "/autorizacion";
  const [root, setRoot] = useState(start);
  const [path, setPath] = useState(start);
  const navigation = useNavigationContainerRef<StackParams>();
  const [ready, setReady] = useState(false);
  const saved = useRef(new Map<string, string[]>());
  const reset = useCallback(
    (paths: string[]) => {
      navigation.reset({
        index: paths.length - 1,
        routes: paths.map((p, i) => ({ name: i ? "Detail" : "Home", params: { path: p } })),
      });
    },
    [navigation],
  );
  const choose = useCallback(
    (tab: string) => {
      if (!navigation.isReady()) return;
      const state = navigation.getRootState();
      if (!state) return;
      const old = state.routes.map((route) => (route.params as StackParams["Home"]).path);
      const currentTab = old[0];
      saved.current.set(currentTab, old);
      const next = tab === currentTab ? [tab] : (saved.current.get(tab) ?? [tab]);
      reset(next);
      setRoot(tab);
      setPath(next[next.length - 1]);
    },
    [navigation, reset],
  );
  const open = useCallback(
    (p: string) => {
      if (!navigation.isReady() || !localRoute(p)) return;
      if (tabs.some((tab) => tab.path === p)) {
        choose(p);
        return;
      }
      if (navigation.getCurrentRoute()?.params?.path !== p)
        navigation.dispatch({ type: "PUSH", payload: { name: "Detail", params: { path: p } } });
    },
    [choose, navigation, tabs],
  );
  useEffect(() => {
    if (ready && pending && member.hasConsent) {
      open(pending);
      consumed();
    }
  }, [ready, pending, member.hasConsent, open, consumed]);
  const logout = useCallback(async () => {
    await request("/api/mobile/session", { method: "DELETE" });
    expired();
  }, [expired]);
  const sidePane = useRef<(() => void) | null>(null);
  const refreshSidePane = useCallback(() => sidePane.current?.(), []);
  const actions = useMemo(
    () => ({ member, open, refreshMember, logout, expired, syncSports, refreshSidePane }),
    [member, open, refreshMember, logout, expired, syncSports, refreshSidePane],
  );
  const nativeTheme = c.dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...nativeTheme,
    colors: {
      ...nativeTheme.colors,
      background: tablet ? "transparent" : c.background,
      card: c.surface,
      primary: c.action,
      text: c.ink,
      border: c.line,
    },
  };
  const split = tablet && member.hasConsent && showsContextPane(root, path, width, fontScale);
  return (
    <Actions.Provider value={actions}>
      <View style={{ flex: 1, backgroundColor: c.surface }}>
        <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1 }}>
          <MemberHeader
            tablet={tablet}
            tabs={tabs}
            selected={root}
            choose={choose}
            home={start}
            canNavigate={member.hasConsent}
            canOperate={
              member.hasConsent &&
              member.access === "MEMBER" &&
              (member.canAccessAdmin ?? member.isAdmin)
            }
            showNotices={member.hasConsent && path !== "/app" && !(split && root === "/app")}
            goBack={tablet && path !== root ? () => navigation.goBack() : undefined}
            open={open}
            toggleTheme={toggleTheme}
          />
          <NavigationContainer
            ref={navigation}
            theme={navTheme}
            onReady={() => setReady(true)}
            onStateChange={() => {
              const current = navigation.getCurrentRoute()?.params?.path;
              if (current) setPath(current);
            }}
          >
            <Background enabled={tablet}>
              <View
                style={{
                  flex: 1,
                  width: "100%",
                  maxWidth: tablet ? desktopPageWidth : undefined,
                  alignSelf: "center",
                  flexDirection: "row",
                }}
              >
                {split && (
                  <View
                    style={{
                      width: Math.min(364, width * 0.32),
                      borderRightWidth: 1,
                      borderColor: c.line,
                    }}
                  >
                    <ScreenView
                      key={root}
                      sidePane
                      refreshRef={sidePane}
                      path={root}
                      open={open}
                      afterConsent={refreshMember}
                      signOut={logout}
                    />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Stack.Navigator
                    initialRouteName="Home"
                    screenOptions={{
                      statusBarStyle: c.dark ? "light" : "dark",
                      headerShown: !tablet,
                      headerBackButtonDisplayMode: "minimal",
                      headerTitle: "",
                      headerShadowVisible: false,
                      headerStyle: { backgroundColor: c.background },
                      headerTintColor: c.ink,
                      contentStyle: { backgroundColor: tablet ? "transparent" : c.background },
                    }}
                  >
                    <Stack.Screen
                      name="Home"
                      component={Destination}
                      initialParams={{ path: start }}
                      options={{ headerShown: false, animation: "none" }}
                    />
                    <Stack.Screen name="Detail" component={Destination} />
                  </Stack.Navigator>
                </View>
              </View>
            </Background>
          </NavigationContainer>
          {!tablet && member.hasConsent && (
            <TabBar tabs={tabs} selected={root} choose={choose} top={false} />
          )}
        </SafeAreaView>
      </View>
    </Actions.Provider>
  );
}
function House({ toggleTheme }: { toggleTheme: () => void }) {
  const c = useColors();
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
      else setError(e instanceof Error ? e.message : t("T-033"));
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
  return (
    <>
      <StatusBar style={c.dark ? "light" : "dark"} />
      {(busy || error) && isTabletDevice ? (
        <AccessLayout title={t(busy ? "T-3020" : "T-040")}>
          {busy ? (
            <ActivityIndicator accessibilityLabel={t("T-3020")} color={c.action} />
          ) : (
            <>
              <ErrorText text={error} />
              <Button onPress={restore} label={t("T-245")} />
            </>
          )}
        </AccessLayout>
      ) : busy ? (
        <Background>
          <View style={{ flex: 1, justifyContent: "center" }}>
            <ActivityIndicator color={c.action} />
          </View>
        </Background>
      ) : error ? (
        <Background>
          <SafeAreaView style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12 }}>
            <ErrorText text={error} />
            <Button onPress={restore} label={t("T-245")} />
          </SafeAreaView>
        </Background>
      ) : activation ? (
        <Activation
          key={activation}
          token={activation}
          onCancel={() => setActivation(null)}
          onSignedIn={async () => {
            await refresh();
            setActivation(null);
          }}
        />
      ) : member ? (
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
      ) : (
        <Login
          onSignedIn={refresh}
          acceptLink={(url) =>
            verifiedDestination(url, origin)?.kind === "activation" && accept(url)
          }
        />
      )}
    </>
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
