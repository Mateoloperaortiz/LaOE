import { launchImageLibraryAsync } from "expo-image-picker";
import { useRef, useState } from "react";
import { View } from "react-native";
import { request, uploadEvidence } from "./api";
import { t, tList } from "./copy";
import { isTabletDevice } from "./tabletDevice";
import { Button, ErrorText, Label } from "./theme";

export function EvidenceField({
  challengeId,
  value,
  onChange,
  disabled,
  onBusyChange,
}: {
  challengeId: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const keys: string[] = JSON.parse(value);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  async function add() {
    if (lock.current || disabled) return;
    lock.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    try {
      const file = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      if (file.canceled) return;
      const key = await uploadEvidence(file.assets[0]);
      onChange(JSON.stringify([...keys, key]));
      setNames((v) => ({ ...v, [key]: file.assets[0].fileName ?? t("T-2429") }));
    } catch (e) {
      setError(e instanceof Error ? e.message : tList("T-2430")[3]);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      lock.current = false;
    }
  }
  async function remove(key: string) {
    if (lock.current || disabled) return;
    lock.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    try {
      await request("/api/mobile/action", {
        method: "POST",
        body: { id: "rewards.discard", values: { challengeId, key } },
      });
      onChange(JSON.stringify(keys.filter((k) => k !== key)));
    } catch (e) {
      setError(e instanceof Error ? e.message : tList("T-2430")[3]);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      lock.current = false;
    }
  }
  return (
    <View style={{ gap: 8 }}>
      {keys.map((key, i) => (
        <View
          key={key}
          style={{
            gap: 8,
            ...(isTabletDevice && {
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
            }),
          }}
        >
          <Label style={isTabletDevice ? { flexShrink: 1 } : undefined}>
            {names[key] ?? String(i + 1)}
          </Label>
          <Button
            secondary
            onPress={() => void remove(key)}
            disabled={busy || disabled}
            label={t("T-1623")}
          />
        </View>
      ))}
      <Button
        secondary
        disabled={disabled || keys.length >= 3}
        busy={busy}
        onPress={add}
        label={t("T-2429")}
      />
      <ErrorText text={error} />
    </View>
  );
}
