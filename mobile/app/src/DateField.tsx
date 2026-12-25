import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, View } from "react-native";
import { t } from "./copy";
import { isTabletDevice } from "./tabletDevice";
import { Button, useColors } from "./theme";

function civilDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export default function DateField({
  label,
  value,
  required,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  required?: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const colors = useColors();
  const [draft, setDraft] = useState<Date | null>(null);
  // Noon in the device's timezone preserves a calendar day across DST transitions.
  const selected = value ? new Date(value + "T12:00:00") : null;
  function commit(day: Date) {
    onChange(civilDate(day));
    setDraft(null);
  }
  return (
    <View
      style={{
        gap: 8,
        ...(isTabletDevice && { alignSelf: "flex-start", width: "100%", maxWidth: 420 }),
      }}
    >
      <Button
        secondary
        disabled={disabled}
        label={selected?.toLocaleDateString("es-CO", { dateStyle: "long" }) ?? t("T-871")}
        accessibilityLabel={[label, value].filter(Boolean).join(", ")}
        onPress={() => setDraft(selected ?? new Date())}
      />
      {draft && (
        <DateTimePicker
          mode="date"
          value={draft}
          accessibilityLabel={label}
          display={Platform.OS === "ios" ? "inline" : "default"}
          themeVariant={colors.dark ? "dark" : "light"}
          onDismiss={() => setDraft(null)}
          onValueChange={(_, day) => (Platform.OS === "ios" ? setDraft(day) : commit(day))}
        />
      )}
      {draft && Platform.OS === "ios" && (
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Button label={t("T-253")} onPress={() => commit(draft)} />
          <Button secondary label={t("T-254")} onPress={() => setDraft(null)} />
        </View>
      )}
      {value && !required && !draft ? (
        <Button secondary disabled={disabled} label={t("T-1077")} onPress={() => onChange("")} />
      ) : null}
    </View>
  );
}
