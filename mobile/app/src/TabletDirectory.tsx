import { useState } from "react";
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import type { Command, ScreenField, Section } from "./api";
import { t } from "./copy";
import { Icon } from "./Icon";
import { PrivateImage } from "./Media";
import { NativeField } from "./NativeField";
import { Button, Card, Label, useColors } from "./theme";

const directoryRoutes = ["/app/personas", "/app/directorio-institucional", "/app/comites"];

export function usesTabletDirectory(path: string, section: Section) {
  if (!directoryRoutes.includes(path)) return false;
  if (section.id === "search")
    return section.rows.length === 1 && !!section.rows[0].action?.id.startsWith("directory.");
  return (
    path !== "/app/comites" &&
    section.rows.length > 0 &&
    section.rows.every((row) => row.avatar && !row.href && !row.action)
  );
}

function Filters({
  command,
  execute,
  busy,
}: {
  command: Command;
  execute: (command: Command, values: Record<string, string>) => void;
  busy: boolean;
}) {
  const c = useColors();
  const [values, setValues] = useState(command.values ?? {});
  const [picker, setPicker] = useState<ScreenField | null>(null);
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "flex-end",
        gap: 12,
        marginBottom: 24,
      }}
    >
      {command.fields?.map((field) => (
        <View key={field.name} style={{ width: 260, maxWidth: "100%", gap: 6 }}>
          <Label kind="label">{field.label}</Label>
          {field.type === "select" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                field.label +
                ", " +
                (field.options?.find((option) => option.value === values[field.name])?.label ?? "")
              }
              disabled={busy}
              onPress={() => setPicker(field)}
              style={{
                minHeight: 50,
                paddingHorizontal: 14,
                flexDirection: "row",
                gap: 8,
                alignItems: "center",
                backgroundColor: c.surface,
                borderWidth: 1,
                borderColor: c.line,
                borderRadius: 14,
              }}
            >
              <Label style={{ flex: 1 }}>
                {field.options?.find((option) => option.value === values[field.name])?.label}
              </Label>
              <Icon name="ChevronRight" color={c.muted} size={16} />
            </Pressable>
          ) : (
            <NativeField
              field={field}
              value={values[field.name] ?? ""}
              disabled={busy}
              onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))}
            />
          )}
        </View>
      ))}
      <Button
        secondary
        label={command.label}
        disabled={busy}
        onPress={() => execute(command, values)}
      />
      {picker && (
        <Modal transparent animationType="fade" onRequestClose={() => setPicker(null)}>
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
              backgroundColor: "rgba(0,18,40,.48)",
            }}
          >
            <Card
              accessibilityViewIsModal
              style={{ width: "100%", maxWidth: 480, maxHeight: "85%", padding: 24, gap: 16 }}
            >
              <Label kind="section">{picker.label}</Label>
              <ScrollView style={{ flexShrink: 1 }}>
                <NativeField
                  field={picker}
                  value={values[picker.name] ?? ""}
                  disabled={busy}
                  onChange={(value) => {
                    setValues((current) => ({ ...current, [picker.name]: value }));
                    setPicker(null);
                  }}
                />
              </ScrollView>
              <Button secondary label={t("T-3298")} onPress={() => setPicker(null)} />
            </Card>
          </View>
        </Modal>
      )}
    </View>
  );
}

export function TabletDirectory({
  path,
  section,
  width,
  execute,
  busy,
}: {
  path: string;
  section: Section;
  width: number;
  execute: (command: Command, values: Record<string, string>) => void;
  busy: boolean;
}) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const scale = Math.max(1, fontScale);
  if (section.id === "search" && section.rows[0].action)
    return <Filters command={section.rows[0].action} execute={execute} busy={busy} />;
  const columns =
    path === "/app/personas" && width >= 960 * scale ? 3 : width >= 590 * scale ? 2 : 1;
  const gap = 16;
  return (
    <View style={{ gap: 12, marginBottom: 24 }}>
      {section.title && <Label kind="section">{section.title}</Label>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
        {section.rows.map((row) => (
          <Card
            key={row.id}
            style={{
              width: (width - (columns - 1) * gap) / columns,
              padding: 18,
              borderWidth: 1,
              borderColor: c.line,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: c.selected,
                }}
              >
                <Label accessible={false} importantForAccessibility="no" kind="card">
                  {row.title
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => word[0])
                    .join("")
                    .toLocaleUpperCase("es")}
                </Label>
                {row.image && (
                  <View style={{ position: "absolute" }}>
                    <PrivateImage avatar path={row.image} label={row.title} />
                  </View>
                )}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Label kind="card">{row.title}</Label>
                {row.meta && (
                  <Label kind="label" color={c.muted}>
                    {row.meta}
                  </Label>
                )}
              </View>
            </View>
            {row.detail && <Label kind="secondary">{row.detail}</Label>}
          </Card>
        ))}
      </View>
    </View>
  );
}
