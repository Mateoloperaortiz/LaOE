import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef } from "react";
import {
  Image,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, tList } from "./copy";
import { Icon, type IconName } from "./Icon";
import { desktopPageWidth } from "./tabletLayout";
import { brand, Label, useColors } from "./theme";

export type Tab = { path: string; label: string; icon: IconName; central?: boolean };
type NavigationProps = { tabs: Tab[]; selected: string; choose: (path: string) => void };

/** Con letra grande las pestañas se desplazan; esto mantiene a la vista la elegida. */
function useSelectedInView(selected: string, scrollable: boolean) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef(new Map<string, { x: number; width: number }>());
  const viewport = useRef(0);
  const offset = useRef(0);
  const reveal = useCallback(() => {
    const bounds = positions.current.get(selected);
    if (!scrollable || !bounds || !viewport.current) return;
    const end = bounds.x + bounds.width;
    const next =
      bounds.x < offset.current ? bounds.x : Math.max(offset.current, end - viewport.current);
    if (Math.abs(next - offset.current) > 1)
      scroller.current?.scrollTo({ x: next, animated: false });
  }, [selected, scrollable]);
  useEffect(reveal, [reveal]);
  return {
    scroller,
    offset,
    measureViewport(width: number) {
      viewport.current = width;
      reveal();
    },
    measureTab(path: string, layout: { x: number; width: number }) {
      positions.current.set(path, layout);
      reveal();
    },
  };
}

export function TabBar({ tabs, selected, choose, top }: NavigationProps & { top: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const scrollable = fontScale > 1.35;
  const { scroller, offset, measureViewport, measureTab } = useSelectedInView(selected, scrollable);
  const items = tabs.map((tab) => (
    <TabButton
      key={tab.path}
      tab={tab}
      active={tab.path === selected}
      top={top}
      scrollWidth={scrollable ? (width - insets.left - insets.right - 8) / tabs.length : undefined}
      onPress={() => choose(tab.path)}
      onLayout={
        scrollable ? ({ nativeEvent }) => measureTab(tab.path, nativeEvent.layout) : undefined
      }
    />
  ));
  return (
    <View
      testID="member-tablist"
      accessibilityRole="tablist"
      style={
        top
          ? { flexDirection: "row", gap: 4, flexShrink: 1 }
          : {
              flexDirection: "row",
              backgroundColor: c.surface,
              paddingHorizontal: 4,
              paddingTop: 3,
              paddingBottom: Math.max(6, insets.bottom),
              width: "100%",
              boxShadow: c.dark ? undefined : "0 4px 18px rgba(0,31,62,.10)",
            }
      }
    >
      {scrollable ? (
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: top ? 4 : 0 }}
          onScroll={({ nativeEvent }) => {
            offset.current = nativeEvent.contentOffset.x;
          }}
          scrollEventThrottle={32}
          onLayout={({ nativeEvent }) => measureViewport(nativeEvent.layout.width)}
        >
          {items}
        </ScrollView>
      ) : (
        items
      )}
    </View>
  );
}

/** Una pestaña: arriba en fila y subrayada; abajo, con el icono sobre el título. */
function TabButton({
  tab,
  active,
  top,
  scrollWidth,
  onPress,
  onLayout,
}: {
  tab: Tab;
  active: boolean;
  top: boolean;
  /** Ancho mínimo cuando la barra se desplaza; sin él, las de abajo se reparten el espacio. */
  scrollWidth: number | undefined;
  onPress: () => void;
  onLayout: PressableProps["onLayout"];
}) {
  const c = useColors();
  const scrollable = scrollWidth !== undefined;
  const style: ViewStyle = {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    ...(top
      ? {
          minHeight: 44,
          paddingHorizontal: 14,
          paddingVertical: 8,
          flexDirection: "row",
          gap: 8,
          backgroundColor: tab.central ? brand.orange : active ? c.subtle : "transparent",
        }
      : {
          flex: scrollable ? undefined : 1,
          minWidth: scrollWidth,
          minHeight: 56,
          paddingHorizontal: scrollable ? 8 : 1,
          paddingVertical: 4,
          flexDirection: "column",
          gap: 2,
          backgroundColor: "transparent",
        }),
  };
  const ink = top && tab.central ? brand.navy : active ? c.ink : c.muted;
  return (
    <Pressable
      testID={"tab-" + tab.icon}
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onLayout={onLayout}
      android_ripple={{ color: c.selected, foreground: true }}
      style={
        Platform.OS === "android"
          ? style
          : ({ pressed }) => [style, { opacity: pressed ? 0.72 : 1 }]
      }
    >
      {top ? (
        <Icon name={tab.icon} color={ink} size={22} />
      ) : (
        <BottomTabIcon tab={tab} active={active} raised={!scrollable} />
      )}
      <Label
        kind="label"
        numberOfLines={1}
        color={ink}
        style={{ fontSize: top ? 14 : 11, lineHeight: top ? 20 : 16, textAlign: "center" }}
      >
        {tab.label}
      </Label>
      {top && active && (
        <View
          pointerEvents="none"
          accessible={false}
          style={{
            position: "absolute",
            bottom: 3,
            left: 13,
            right: 13,
            height: 3,
            borderRadius: 2,
            backgroundColor: ink,
          }}
        />
      )}
    </Pressable>
  );
}

function BottomTabIcon({ tab, active, raised }: { tab: Tab; active: boolean; raised: boolean }) {
  const c = useColors();
  const shape = tab.central
    ? { backgroundColor: brand.orange, width: 46, height: 46, borderRadius: 24 }
    : {
        backgroundColor: active ? c.selected : "transparent",
        width: 38,
        height: 27,
        borderRadius: 14,
      };
  return (
    <View
      style={{
        ...shape,
        marginTop: tab.central && raised ? -14 : 0,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Icon name={tab.icon} color={tab.central ? brand.navy : active ? c.action : c.muted} />
    </View>
  );
}

type HeaderProps = NavigationProps & {
  tablet: boolean;
  home: string;
  canNavigate: boolean;
  canOperate: boolean;
  showNotices: boolean;
  goBack?: () => void;
  open: (path: string) => void;
  toggleTheme: () => void;
};
export function MemberHeader({
  tablet,
  tabs,
  selected,
  choose,
  home,
  canNavigate,
  canOperate,
  showNotices,
  goBack,
  open,
  toggleTheme,
}: HeaderProps) {
  const c = useColors();
  const { width, fontScale } = useWindowDimensions();
  const secondRow = tablet && width < (canOperate ? 875 : 775) * Math.max(fontScale, 1);
  const nav =
    tablet && canNavigate ? <TabBar tabs={tabs} selected={selected} choose={choose} top /> : null;
  return (
    <View
      style={{ backgroundColor: c.surface, borderBottomWidth: tablet ? 1 : 0, borderColor: c.line }}
    >
      <View
        style={{
          maxWidth: tablet ? desktopPageWidth : undefined,
          width: "100%",
          alignSelf: "center",
          paddingHorizontal: tablet ? 24 : 18,
          paddingVertical: tablet ? 8 : 0,
          gap: 8,
        }}
      >
        <View
          style={{
            minHeight: tablet ? 48 : 56,
            flexDirection: "row",
            alignItems: "center",
            gap: tablet ? 12 : 8,
          }}
        >
          <HomeLink tablet={tablet} disabled={!canNavigate} onPress={() => choose(home)} />
          {!secondRow && nav}
          <View style={{ flex: 1 }} />
          {goBack && <HeaderButton label={t("T-5278")} icon="ArrowLeft" onPress={goBack} />}
          {tablet && canOperate && (
            <HeaderButton
              label={t("T-2090")}
              accessibilityRole="link"
              onPress={() => open("/admin")}
              style={{ paddingHorizontal: 12 }}
            >
              <Label kind="card" style={{ fontSize: 15 }}>
                {t("T-236")}
              </Label>
            </HeaderButton>
          )}
          {showNotices && (
            <HeaderButton
              label={tList("T-4884")[0]}
              icon="Bell"
              onPress={() => open("/app/avisos")}
            />
          )}
          <HeaderButton
            label={tList("T-034")[c.dark ? 1 : 0]}
            icon={c.dark ? "Sun" : "Moon"}
            onPress={toggleTheme}
          />
        </View>
        {secondRow && nav}
      </View>
    </View>
  );
}

function HomeLink({
  tablet,
  ...props
}: Pick<PressableProps, "disabled" | "onPress"> & { tablet: boolean }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t("T-1660")}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
      {...props}
    >
      <Image
        source={require("../assets/logo.png")}
        resizeMode="contain"
        style={{ width: tablet ? 32 : 35, height: tablet ? 40 : 42, tintColor: c.ink }}
      />
      <Label kind={tablet ? "card" : "section"}>{t("T-1660")}</Label>
    </Pressable>
  );
}

function HeaderButton({
  label,
  icon,
  style,
  children,
  ...props
}: Omit<PressableProps, "style" | "children"> & {
  label: string;
  icon?: IconName;
  style?: ViewStyle;
  children?: ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        minWidth: 44,
        minHeight: 44,
        borderRadius: 14,
        backgroundColor: c.subtle,
        justifyContent: "center",
        alignItems: "center",
        ...style,
      }}
      {...props}
    >
      {icon ? <Icon name={icon} color={c.ink} /> : children}
    </Pressable>
  );
}
