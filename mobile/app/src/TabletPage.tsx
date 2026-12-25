import { Pressable, View } from "react-native";
import type { Row, Screen, Section } from "./api";
import { Icon } from "./Icon";
import { Label, useColors } from "./theme";

type PageHeadingProps = {
  screen: Screen;
  tools: Section[];
  sections: Section[];
  selected: string | undefined;
  sidebar: boolean;
  path: string;
  busy: boolean;
  jump: (id: string) => void;
  open: (href: string) => void;
  pressRow: (row: Row) => void;
};

export function TabletPageHeading({
  screen,
  tools,
  sections,
  selected,
  sidebar,
  path,
  busy,
  jump,
  open,
  pressRow,
}: PageHeadingProps) {
  const c = useColors();
  function control(
    key: string,
    title: string,
    onPress: () => void,
    active = false,
    disabled = false,
  ) {
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityState={{ selected: active, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({
          alignSelf: "flex-start",
          maxWidth: "100%",
          minHeight: 44,
          justifyContent: "center",
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 10,
          backgroundColor: active || pressed ? c.selected : c.surface,
        })}
      >
        <Label kind={active ? "card" : "secondary"} color={c.ink}>
          {title}
        </Label>
      </Pressable>
    );
  }
  return (
    <View testID="tablet-page-heading" style={{ gap: 20 }}>
      <View style={{ gap: 8 }}>
        {screen.eyebrow && (
          <Label kind="label" color={c.muted}>
            {screen.eyebrow}
          </Label>
        )}
        <Label kind="title" style={{ fontSize: sidebar ? 30 : 28, lineHeight: sidebar ? 37 : 34 }}>
          {screen.title}
        </Label>
        {!!screen.subtitle && <Label color={c.muted}>{screen.subtitle}</Label>}
      </View>
      {!!screen.links?.length && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {screen.links.map((link) =>
            control(link.id, link.title, () => open(link.href), link.href === path),
          )}
        </View>
      )}
      {tools.map((section) => (
        <View key={section.id} style={{ gap: 8 }}>
          {section.title && <Label kind="card">{section.title}</Label>}
          {section.description && <Label kind="secondary">{section.description}</Label>}
          {section.link &&
            control(
              section.link.href,
              section.link.title,
              () => section.link && open(section.link.href),
            )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {section.rows.map((row) =>
              control(
                row.id,
                row.action && row.title !== row.action.label
                  ? [row.title, row.action.label].filter(Boolean).join(" · ")
                  : row.title,
                () => pressRow(row),
                row.href === path,
                busy,
              ),
            )}
          </View>
        </View>
      ))}
      {sidebar && sections.length > 1 && (
        <View style={{ gap: 2, paddingTop: 12, borderTopWidth: 1, borderColor: c.line }}>
          {sections.map((section) => (
            <Pressable
              key={section.id}
              accessibilityRole="button"
              accessibilityState={{ selected: selected === section.id }}
              onPress={() => jump(section.id)}
              style={({ pressed }) => ({
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderLeftWidth: 3,
                borderLeftColor: selected === section.id ? c.action : "transparent",
                borderRadius: 8,
                backgroundColor: selected === section.id || pressed ? c.selected : "transparent",
              })}
            >
              <Label kind="card">{section.title}</Label>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function TabletLinks({
  rows,
  open,
  busy,
}: {
  rows: Row[];
  open: (row: Row) => void;
  busy: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 12, marginBottom: 10 }}>
      {rows.map((row) => (
        <Pressable
          key={row.id}
          accessibilityRole="link"
          disabled={busy}
          onPress={() => open(row)}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            minHeight: 58,
            padding: 16,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: c.line,
            backgroundColor: pressed ? c.selected : c.surface,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          })}
        >
          <View style={{ flex: 1, gap: 4 }}>
            {!!row.meta && (
              <Label kind="label" color={c.muted}>
                {row.meta}
              </Label>
            )}
            <Label kind="card">{row.title}</Label>
            {!!row.detail && <Label kind="secondary">{row.detail}</Label>}
          </View>
          <Icon name="ChevronRight" size={18} color={c.muted} />
        </Pressable>
      ))}
    </View>
  );
}
