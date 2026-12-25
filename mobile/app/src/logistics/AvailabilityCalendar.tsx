import { Pressable, View } from "react-native";
import { Choice } from "../controls";
import { t } from "../copy";
import { Button, Label, useColors } from "../theme";
import { type AvailabilityProps, clock, DayChoice } from "./availabilityControls";
import { halfHours } from "./useAvailability";

function slotContent({ data, state }: AvailabilityProps, slot: number) {
  const { comparison, inspected, own } = state;
  if (comparison) {
    const n = comparison.counts[slot] ?? 0;
    const selected = slot === inspected;
    return {
      selected,
      tinted: n > 0,
      text: `${n}/${comparison.total}`,
      status: t("T-4618", { n, total: comparison.total }),
      role: "button" as const,
      accessibilityState: { selected },
      disabled: false,
      press: () => state.setInspected(slot),
    };
  }
  const selected = own.slots.has(slot);
  return {
    selected,
    tinted: false,
    text: selected ? "✓" : "—",
    status: t(selected ? "T-4620" : "T-4621"),
    role: "checkbox" as const,
    accessibilityState: { checked: selected, disabled: data.closed },
    disabled: data.closed || state.busy,
    press: () => own.toggle(slot),
  };
}

function Slot({ data, state, day, minute }: AvailabilityProps & { day: number; minute: number }) {
  const c = useColors();
  const { showAll } = state;
  const content = slotContent({ data, state }, day * 48 + minute / 30);
  const { selected, tinted, text } = content;
  return (
    <Pressable
      accessibilityRole={content.role}
      accessibilityLabel={t("T-4622", {
        día: data.days[day],
        inicio: clock(minute),
        fin: clock(minute + 30),
        estado: content.status,
      })}
      accessibilityState={content.accessibilityState}
      disabled={content.disabled}
      onPress={content.press}
      style={{
        minWidth: showAll ? 0 : 86,
        flex: showAll ? 1 : undefined,
        minHeight: 44,
        paddingHorizontal: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? c.action : tinted ? c.selected : c.panel,
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 8,
      }}
    >
      <Label kind="label" color={selected ? c.onAction : c.ink}>
        {showAll ? text : `${clock(minute)}  ${text}`}
      </Label>
    </Pressable>
  );
}

function WeekGrid({ data, state }: AvailabilityProps) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", gap: 4 }}>
        <Label style={{ width: 48 }}>{t("T-4674")}</Label>
        {data.days.map((label) => (
          <Label key={label} kind="label" style={{ flex: 1 }}>
            {label}
          </Label>
        ))}
      </View>
      {halfHours(data.startMinute, data.endMinute).map((minute) => (
        <View key={minute} style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
          <Label kind="label" style={{ width: 48 }}>
            {clock(minute)}
          </Label>
          {data.days.map((label, day) => (
            <Slot key={label} data={data} state={state} day={day} minute={minute} />
          ))}
        </View>
      ))}
    </View>
  );
}

function DayGrid({ data, state }: AvailabilityProps) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
      {halfHours(data.startMinute, data.endMinute).map((minute) => (
        <Slot key={minute} data={data} state={state} day={state.day} minute={minute} />
      ))}
    </View>
  );
}

export function AvailabilityCalendar({ data, state }: AvailabilityProps) {
  const { comparison, showAll } = state;
  const ownLabel = t(data.pollId ? "T-4644" : "T-4601");
  return (
    <>
      {data.comparison ? (
        <Choice
          label={data.group?.name ?? t("T-4612")}
          options={[
            { value: "me", label: ownLabel },
            { value: "group", label: t("T-4645") },
          ]}
          select={(v) => state.setCompare(v === "group")}
          value={comparison ? "group" : "me"}
        />
      ) : (
        <Label kind="section">{ownLabel}</Label>
      )}
      <Label>
        {comparison
          ? t("T-4615", { n: comparison.answered, total: comparison.total })
          : t("T-4605")}
      </Label>
      {state.wide && (
        <Button secondary label={t(showAll ? "T-4677" : "T-4676")} onPress={state.toggleAll} />
      )}
      {!showAll && <DayChoice data={data} state={state} />}
      {showAll ? <WeekGrid data={data} state={state} /> : <DayGrid data={data} state={state} />}
    </>
  );
}
