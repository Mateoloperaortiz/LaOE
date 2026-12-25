import { lazy, Suspense } from "react";
import {
  ActivityIndicator,
  Pressable,
  Switch,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import type { ScreenField } from "./api";
import { DateField as LogisticsDateField } from "./logistics/controls";
import { isTabletDevice } from "./tabletDevice";
import { Label, useColors, useInputStyle } from "./theme";

const DateField = lazy(() => import("./DateField"));

function parseList(value: string): unknown[] {
  try {
    const items: unknown = JSON.parse(value);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}
const selectedValues = (value: string) =>
  parseList(value).filter((item) => typeof item === "string");

export function hasAnswer(field: ScreenField, value: string | undefined) {
  if (!value?.trim()) return false;
  if (field.type === "multiselect") return selectedValues(value).length > 0;
  if (field.type === "evidence") return parseList(value).length > 0;
  return field.type !== "checkbox" || value === "on";
}

type FieldProps = {
  field: ScreenField;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
};

export function NativeField(props: FieldProps) {
  const c = useColors();
  const { field, value, disabled, onChange } = props;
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
  if (type === "select" || type === "multiselect") return <ChoiceField {...props} />;
  return <TypedField {...props} />;
}

function ChoiceField({ field, value, disabled, onChange }: FieldProps) {
  const c = useColors();
  const multi = field.type === "multiselect";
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

const inputProps: Partial<Record<ScreenField["type"], TextInputProps>> = {
  multiline: { multiline: true },
  number: { keyboardType: "numeric" },
  phone: { keyboardType: "phone-pad", autoComplete: "tel" },
  email: {
    keyboardType: "email-address",
    autoComplete: "email",
    autoCapitalize: "none",
    autoCorrect: false,
  },
  password: {
    secureTextEntry: true,
    autoComplete: "new-password",
    autoCapitalize: "none",
    autoCorrect: false,
  },
};

function TypedField({ field, value, disabled, onChange }: FieldProps) {
  const style = useInputStyle();
  const multiline = field.type === "multiline";
  const currentPassword =
    field.type === "password" && ["current", "stepUpPassword"].includes(field.name);
  return (
    <TextInput
      accessibilityLabel={field.label}
      accessibilityHint={field.help}
      editable={!disabled}
      value={value}
      onChangeText={onChange}
      secureTextEntry={false}
      multiline={false}
      keyboardType="default"
      {...inputProps[field.type]}
      {...(currentPassword && { autoComplete: "current-password" })}
      style={{
        ...style,
        padding: 14,
        minHeight: multiline ? 100 : 48,
        textAlignVertical: multiline ? "top" : "center",
      }}
    />
  );
}
