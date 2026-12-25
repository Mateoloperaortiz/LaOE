import { Pressable, View } from "react-native";
import type { Screen } from "./api";
import { Icon } from "./Icon";
import { Label, useColors } from "./theme";

export function MemberHomeHeader({
  screen,
  home,
  open,
  desktop = false,
}: {
  screen: Screen;
  home: NonNullable<Screen["home"]>;
  open: (path: string) => void;
  desktop?: boolean;
}) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        alignItems: "flex-start",
        columnGap: 20,
        rowGap: 8,
      }}
    >
      <View style={{ flexShrink: 1, gap: desktop ? 8 : 4 }}>
        <Label kind="title">{screen.title}</Label>
        {screen.subtitle && <Label color={c.muted}>{screen.subtitle}</Label>}
      </View>
      <View style={{ flexDirection: "row", flexShrink: 1, gap: 12, alignItems: "flex-start" }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={home.unreadLabel}
          onPress={() => open("/app/avisos")}
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: c.subtle,
          }}
        >
          <Icon name="Bell" size={20} color={c.ink} />
          {home.unread > 0 && (
            <View
              style={{
                position: "absolute",
                right: -2,
                top: -2,
                paddingHorizontal: 5,
                borderRadius: 12,
                backgroundColor: c.action,
              }}
            >
              <Label kind="label" color={c.onAction}>
                {home.unread > 99 ? "99+" : home.unread}
              </Label>
            </View>
          )}
        </Pressable>
        {home.balance && (
          <Pressable
            accessibilityRole="link"
            onPress={() => open("/app/gh-points")}
            style={{
              minHeight: 48,
              flexShrink: 1,
              gap: 2,
              justifyContent: "center",
              alignItems: desktop ? "flex-end" : "flex-start",
            }}
          >
            <Label kind="card">{home.balance.label}</Label>
            <Label kind="secondary" color={c.ink}>
              {home.balance.linkLabel}
            </Label>
          </Pressable>
        )}
      </View>
    </View>
  );
}
