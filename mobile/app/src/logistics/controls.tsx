import DateTimePicker from "@react-native-community/datetimepicker";
import { useRef, useState } from "react";
import { Platform, Pressable, TextInput, View } from "react-native";
import { request } from "../api";
import { t } from "../copy";
import { Button, Label, useColors } from "../theme";

type Values = Record<string, string>;
export function useSubmit() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function send(id: string, values: Values, success: (href: string) => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const { href } = await request<{ href: string }>("/api/mobile/action", {
        method: "POST",
        body: { id, values },
      });
      success(href);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("T-033"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { send, busy, message, setMessage };
}

export function Choice<T extends string>({
  label,
  options,
  value,
  select,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  select: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Label kind="card">{label}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {options.map((o) => (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: o.value === value }}
            onPress={() => select(o.value)}
            style={{
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 12,
              backgroundColor: o.value === value ? c.action : c.panel,
              borderWidth: 1,
              borderColor: c.line,
            }}
          >
            <Label kind="secondary" color={o.value === value ? c.onAction : c.ink}>
              {o.label}
            </Label>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
export function Field({
  label,
  value,
  change,
  multi,
  limit,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  multi?: boolean;
  limit?: number;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Label kind="card">{label}</Label>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={change}
        multiline={multi}
        maxLength={limit}
        style={{
          color: c.ink,
          backgroundColor: c.panel,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: c.line,
          padding: 12,
          minHeight: multi ? 92 : 46,
          fontFamily: "Jakarta",
        }}
      />
    </View>
  );
}
const pad = (n: number) => String(n).padStart(2, "0");
function wallDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value);
  return match
    ? new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        Number(match[4] ?? 12),
        Number(match[5] ?? 0),
      )
    : new Date();
}
function dateString(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function DateField({
  label,
  value,
  change,
  time,
  min,
  max,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  time?: boolean;
  min?: string;
  max?: string;
}) {
  const [mode, setMode] = useState<"date" | "time" | null>(null);
  const date = wallDate(value);
  function update(next: Date) {
    const day = mode === "time" ? value.slice(0, 10) || dateString(next) : dateString(next);
    const hour =
      mode === "time"
        ? `${pad(next.getHours())}:${pad(next.getMinutes())}`
        : value.slice(11, 16) || "08:00";
    change(day + (time ? `T${hour}` : ""));
  }
  return (
    <View style={{ gap: 6 }}>
      <Label kind="card">{label}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button
          secondary
          label={value.slice(0, 10) || label}
          accessibilityLabel={`${label} ${value.slice(0, 10)}`}
          onPress={() => setMode("date")}
        />
        {time && (
          <Button
            secondary
            label={value.slice(11, 16) || "08:00"}
            accessibilityLabel={`${label} ${value.slice(11, 16)}`}
            onPress={() => setMode("time")}
          />
        )}
      </View>
      {mode && (
        <DateTimePicker
          mode={mode}
          value={date}
          display={Platform.OS === "ios" ? (mode === "date" ? "inline" : "spinner") : "default"}
          minimumDate={mode === "date" && min ? wallDate(min) : undefined}
          maximumDate={mode === "date" && max ? wallDate(max) : undefined}
          onDismiss={() => setMode(null)}
          onValueChange={(_, d) => {
            if (Platform.OS === "android") setMode(null);
            update(d);
          }}
        />
      )}
      {mode && Platform.OS === "ios" && (
        <Button secondary label={t("T-253")} onPress={() => setMode(null)} />
      )}
    </View>
  );
}
