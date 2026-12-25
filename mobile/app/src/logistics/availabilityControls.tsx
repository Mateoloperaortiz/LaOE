import { Alert, View } from "react-native";
import type { AvailabilityPanelData } from "@/shared/lib/mobile-logistics";
import { Choice } from "../controls";
import { t } from "../copy";
import { twoDigits } from "../dates";
import { Button, Label } from "../theme";
import type { AvailabilityState } from "./useAvailability";

export type AvailabilityProps = { data: AvailabilityPanelData; state: AvailabilityState };

export const clock = (minute: number) =>
  `${twoDigits(Math.floor(minute / 60))}:${twoDigits(minute % 60)}`;

export function Step({
  label,
  value,
  set,
  min,
  max,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  min: number;
  max: number;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <Label>
        {label} · {clock(value)}
      </Label>
      <Button
        secondary
        label="−"
        accessibilityLabel={`${label} ${clock(value - 30)}`}
        onPress={() => set(value - 30)}
        disabled={value <= min}
      />
      <Button
        secondary
        label="+"
        accessibilityLabel={`${label} ${clock(value + 30)}`}
        onPress={() => set(value + 30)}
        disabled={value >= max}
      />
    </View>
  );
}

export function confirmAction(message: string, label: string, action: () => void) {
  Alert.alert(label, message, [
    { text: t("T-254"), style: "cancel" },
    { text: label, style: "destructive", onPress: action },
  ]);
}

export function DayChoice({ data, state }: AvailabilityProps) {
  return (
    <Choice
      label={t("T-4656")}
      options={data.days.map((label, i) => ({ value: String(i), label }))}
      value={String(state.day)}
      select={(day) => state.setDay(Number(day))}
    />
  );
}
