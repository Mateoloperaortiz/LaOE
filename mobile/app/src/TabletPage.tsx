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
          {screen.links.map((link) => (
            <Chip
              key={link.id}
              title={link.title}
              selected={link.href === path}
              onPress={() => open(link.href)}
            />
          ))}
        </View>
      )}
      {tools.map((section) => (
        <ToolSection
          key={section.id}
          section={section}
          path={path}
          busy={busy}
          open={open}
          pressRow={pressRow}
        />
      ))}
      {sidebar && sections.length > 1 && (
        <SectionIndex sections={sections} selected={selected} jump={jump} />
      )}
    </View>
  );
}

function Chip({
  title,
  onPress,
  selected = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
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
        backgroundColor: selected || pressed ? c.selected : c.surface,
      })}
    >
      <Label kind={selected ? "card" : "secondary"} color={c.ink}>
        {title}
      </Label>
    </Pressable>
  );
}

function ToolSection({
  section: { title, description, link, rows },
  path,
  busy,
  open,
  pressRow,
}: { section: Section } & Pick<PageHeadingProps, "path" | "busy" | "open" | "pressRow">) {
  return (
    <View style={{ gap: 8 }}>
      {title && <Label kind="card">{title}</Label>}
      {description && <Label kind="secondary">{description}</Label>}
      {link && <Chip title={link.title} onPress={() => open(link.href)} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {rows.map((row) => (
          <Chip
            key={row.id}
            title={[...new Set([row.title, row.action?.label])].filter(Boolean).join(" · ")}
            selected={row.href === path}
            disabled={busy}
            onPress={() => pressRow(row)}
          />
        ))}
      </View>
    </View>
  );
}

/** El índice lateral de las secciones de la página. */
function SectionIndex({
  sections,
  selected,
  jump,
}: Pick<PageHeadingProps, "sections" | "selected" | "jump">) {
  const c = useColors();
  return (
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
