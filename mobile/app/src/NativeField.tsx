import { lazy, Suspense } from "react";
import { ActivityIndicator, Pressable, Switch, TextInput, View } from "react-native";
import type { ScreenField } from "./api";
import { DateField as LogisticsDateField } from "./logistics/controls";
import { isTabletDevice } from "./tabletDevice";
import { Label, useColors } from "./theme";

const DateField = lazy(() => import("./DateField"));

function selectedValues(value: string): string[] {
  try {
    const values: unknown = JSON.parse(value);
    if (Array.isArray(values))
      return values.filter((item): item is string => typeof item === "string");
  } catch {}
  return [];
}

export function hasAnswer(field: ScreenField, value: string | undefined) {
  if (!value?.trim()) return false;
  if (field.type === "multiselect") return selectedValues(value).length > 0;
  if (field.type === "evidence") {
    try {
      const items: unknown = JSON.parse(value);
      return Array.isArray(items) && items.length > 0;
    } catch {
      return false;
    }
  }
  return field.type !== "checkbox" || value === "on";
}

export function NativeField({
  field,
  value,
  disabled,
  onChange,
}: {
  field: ScreenField;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const c = useColors();
  const { type, label } = field;
  if (type === "datetime")
    return <LogisticsDateField time label={label} value={value} change={onChange} />;
  if (type === "date")
    return (
      <Suspense fallback={<ActivityIndicator color={c.action} />}>
        <DateField
          label={label}
          value={value}
          required={field.required}
          disabled={disabled}
          onChange={onChange}
        />
      </Suspense>
    );
  if (type === "checkbox")
    return (
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        value={value === "on"}
        onValueChange={(on) => onChange(on ? "on" : "")}
      />
    );
  if (type === "select" || type === "multiselect") {
    const multi = type === "multiselect";
    const selected = multi ? selectedValues(value) : [value];
    return (
      <View
        accessibilityRole={multi ? undefined : "radiogroup"}
        style={{ gap: 8, ...(isTabletDevice && { flexDirection: "row", flexWrap: "wrap" }) }}
      >
        {field.options?.map((option) => {
          const checked = selected.includes(option.value);
          function choose() {
            if (!multi) return onChange(checked && !field.required ? "" : option.value);
            onChange(
              JSON.stringify(
                checked
                  ? selected.filter((item) => item !== option.value)
                  : [...selected, option.value],
              ),
            );
          }
          return (
            <Pressable
              key={option.value}
              accessibilityRole={multi ? "checkbox" : "radio"}
              accessibilityLabel={option.label}
              accessibilityState={{ checked, disabled }}
              disabled={disabled}
              onPress={choose}
              style={{
                ...(isTabletDevice && {
                  flexBasis: 200,
                  flexGrow: 1,
                  maxWidth: "100%",
                  borderWidth: 1,
                  borderColor: checked ? c.action : c.line,
                }),
                padding: 14,
                minHeight: 48,
                borderRadius: 14,
                backgroundColor: checked ? c.selected : c.surface,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
              }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: multi ? 4 : 10,
                  borderWidth: 2,
                  borderColor: checked ? c.action : c.muted,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {checked && (
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: multi ? 1 : 5,
                      backgroundColor: c.action,
                    }}
                  />
                )}
              </View>
              <Label style={{ flex: 1 }}>{option.label}</Label>
            </Pressable>
          );
        })}
      </View>
    );
  }
  const password = type === "password";
  const autocomplete = password
    ? field.name === "current" || field.name === "stepUpPassword"
      ? "current-password"
      : "new-password"
    : type === "email"
      ? "email"
      : type === "phone"
        ? "tel"
        : undefined;
  return (
    <TextInput
      accessibilityLabel={label}
      accessibilityHint={field.help}
      editable={!disabled}
      value={value}
      onChangeText={onChange}
      secureTextEntry={password}
      autoComplete={autocomplete}
      autoCapitalize={password || type === "email" ? "none" : undefined}
      autoCorrect={password || type === "email" ? false : undefined}
      multiline={type === "multiline"}
      keyboardType={
        type === "number"
          ? "numeric"
          : type === "phone"
            ? "phone-pad"
            : type === "email"
              ? "email-address"
              : "default"
      }
      style={{
        backgroundColor: c.surface,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: 14,
        padding: 14,
        fontFamily: "Jakarta",
        fontSize: 16,
        minHeight: type === "multiline" ? 100 : 48,
        textAlignVertical: type === "multiline" ? "top" : "center",
        color: c.body,
      }}
    />
  );
}
