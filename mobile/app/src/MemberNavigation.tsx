import { type ComponentRef, useCallback, useEffect, useRef } from "react";
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t, tList } from "./copy";
import { Icon, type IconName } from "./Icon";
import { desktopPageWidth } from "./tabletLayout";
import { Label, useColors } from "./theme";

export type Tab = { path: string; label: string; icon: IconName; central?: boolean };
type NavigationProps = { tabs: Tab[]; selected: string; choose: (path: string) => void };

export function TabBar({ tabs, selected, choose, top }: NavigationProps & { top: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const scrollable = fontScale > 1.35;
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
  const items = tabs.map((tab) => {
    const active = tab.path === selected;
    const style: ViewStyle = {
      flex: top || scrollable ? undefined : 1,
      minWidth:
        !top && scrollable ? (width - insets.left - insets.right - 8) / tabs.length : undefined,
      minHeight: top ? 44 : 56,
      paddingHorizontal: top ? 14 : scrollable ? 8 : 1,
      paddingVertical: top ? 8 : 4,
      flexDirection: top ? "row" : "column",
      alignItems: "center",
      justifyContent: "center",
      gap: top ? 8 : 2,
      borderRadius: 14,
      backgroundColor: top
        ? tab.central
          ? c.orange
          : active
            ? c.subtle
            : "transparent"
        : "transparent",
    };
    const ink = top && tab.central ? "#001f3e" : active ? c.ink : c.muted;
    return (
      <Pressable
        key={tab.path}
        testID={"tab-" + tab.icon}
        accessibilityRole="tab"
        accessibilityLabel={tab.label}
        accessibilityState={{ selected: active }}
        onPress={() => choose(tab.path)}
        onLayout={
          scrollable
            ? ({ nativeEvent: { layout } }) => {
                positions.current.set(tab.path, layout);
                reveal();
              }
            : undefined
        }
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
          <View
            style={{
              backgroundColor: tab.central ? c.orange : active ? c.selected : "transparent",
              width: tab.central ? 46 : 38,
              height: tab.central ? 46 : 27,
              marginTop: tab.central && !scrollable ? -14 : 0,
              borderRadius: tab.central ? 24 : 14,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Icon name={tab.icon} color={tab.central ? "#001f3e" : active ? c.action : c.muted} />
          </View>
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
  });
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
          onLayout={({ nativeEvent }) => {
            viewport.current = nativeEvent.layout.width;
            reveal();
          }}
        >
          {items}
        </ScrollView>
      ) : (
        items
      )}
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
  const utility: ViewStyle = {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: c.subtle,
    justifyContent: "center",
    alignItems: "center",
  };
  const brand = (
    <>
      <Image
        source={require("../assets/logo.png")}
        resizeMode="contain"
        style={{ width: tablet ? 32 : 35, height: tablet ? 40 : 42, tintColor: c.ink }}
      />
      <Label kind={tablet ? "card" : "section"}>{t("T-1660")}</Label>
    </>
  );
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
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("T-1660")}
            disabled={!canNavigate}
            onPress={() => choose(home)}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
          >
            {brand}
          </Pressable>
          {!secondRow && nav}
          <View style={{ flex: 1 }} />
          {goBack && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("T-5278")}
              style={utility}
              onPress={goBack}
            >
              <Icon name="ArrowLeft" color={c.ink} />
            </Pressable>
          )}
          {tablet && canOperate && (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("T-2090")}
              style={[utility, { paddingHorizontal: 12 }]}
              onPress={() => open("/admin")}
            >
              <Label kind="card" style={{ fontSize: 15 }}>
                {t("T-236")}
              </Label>
            </Pressable>
          )}
          {showNotices && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tList("T-4884")[0]}
              style={utility}
              onPress={() => open("/app/avisos")}
            >
              <Icon name="Bell" color={c.ink} />
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tList("T-034")[c.dark ? 1 : 0]}
            style={utility}
            onPress={toggleTheme}
          >
            <Icon name={c.dark ? "Sun" : "Moon"} color={c.ink} />
          </Pressable>
        </View>
        {secondRow && nav}
      </View>
    </View>
  );
}
