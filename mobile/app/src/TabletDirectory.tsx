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
  const [values, setValues] = useState(command.values ?? {});
  const [picker, setPicker] = useState<ScreenField | null>(null);
  const change = (name: string, value: string) =>
    setValues((current) => ({ ...current, [name]: value }));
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
            <PickerButton
              label={field.label}
              value={field.options?.find((option) => option.value === values[field.name])?.label}
              disabled={busy}
              onPress={() => setPicker(field)}
            />
          ) : (
            <NativeField
              field={field}
              value={values[field.name] ?? ""}
              disabled={busy}
              onChange={(value) => change(field.name, value)}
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
        <OptionPicker
          field={picker}
          value={values[picker.name] ?? ""}
          disabled={busy}
          choose={(value) => {
            change(picker.name, value);
            setPicker(null);
          }}
          close={() => setPicker(null)}
        />
      )}
    </View>
  );
}

function PickerButton({
  label,
  value,
  disabled,
  onPress,
}: {
  label: string;
  value: string | undefined;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value ?? ""}`}
      disabled={disabled}
      onPress={onPress}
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
      <Label style={{ flex: 1 }}>{value}</Label>
      <Icon name="ChevronRight" color={c.muted} size={16} />
    </Pressable>
  );
}

function OptionPicker({
  field,
  value,
  disabled,
  choose,
  close,
}: {
  field: ScreenField;
  value: string;
  disabled: boolean;
  choose: (value: string) => void;
  close: () => void;
}) {
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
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
          <Label kind="section">{field.label}</Label>
          <ScrollView style={{ flexShrink: 1 }}>
            <NativeField field={field} value={value} disabled={disabled} onChange={choose} />
          </ScrollView>
          <Button secondary label={t("T-3298")} onPress={close} />
        </Card>
      </View>
    </Modal>
  );
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).slice(0, 2);
  return words
    .map((word) => word[0])
    .join("")
    .toLocaleUpperCase("es");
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
                  {initials(row.title)}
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
