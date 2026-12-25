import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useIsFocused,
} from "@react-navigation/native";
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from "@react-navigation/native-stack";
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
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type Member, request } from "./api";
import { t, tList } from "./copy";
import type { IconName } from "./Icon";
import { MemberHeader, type Tab, TabBar } from "./MemberNavigation";
import { ScreenView } from "./ScreenView";
import { isTabletDevice } from "./tabletDevice";
import { desktopPageWidth, isTabletWindow, showsContextPane } from "./tabletLayout";
import { Background, useColors } from "./theme";
import { type StackParams, useMemberNavigation } from "./useMemberNavigation";

const GameScreen = lazy(() =>
  import("./games/GameScreen").then((module) => ({ default: module.GameScreen })),
);
const SportsScreen = lazy(() =>
  import("./sports/SportsScreen").then((module) => ({ default: module.SportsScreen })),
);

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
  const { path } = route.params;
  const sport = /^\/app\/deportes(?:\/([a-z0-9]{1,64}))?$/.exec(path);
  const game = gamePaths.find((g) => path === "/app/juegos/" + g);
  return (
    <Background enabled={!isTabletWindow(width, height, isTabletDevice)}>
      <Suspense fallback={<ActivityIndicator accessibilityLabel={t("T-3020")} />}>
        {sport ? (
          <SportsScreen key={path} id={sport[1]} focused={focused} open={open} sync={syncSports} />
        ) : game ? (
          <GameScreen
            game={game}
            accountKey={member.email.toLowerCase()}
            onSessionExpired={expired}
          />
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
      </Suspense>
    </Background>
  );
}
/** La casa con sesión abierta: barra, pila de pantallas y, en tableta ancha, el panel de la pestaña. */
export function MemberApp({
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
  const { navigation, root, path, choose, open, onStateChange } = useMemberNavigation(tabs, start);
  const [ready, setReady] = useState(false);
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
            theme={navigationTheme(c, tablet)}
            onReady={() => setReady(true)}
            onStateChange={onStateChange}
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
                  <MemberStack start={start} tablet={tablet} />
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

function navigationTheme(c: ReturnType<typeof useColors>, tablet: boolean) {
  const base = c.dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: tablet ? "transparent" : c.background,
      card: c.surface,
      primary: c.action,
      text: c.ink,
      border: c.line,
    },
  };
}

function MemberStack({ start, tablet }: { start: string; tablet: boolean }) {
  const c = useColors();
  return (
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
  );
}
