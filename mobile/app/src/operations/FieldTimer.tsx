import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import type { FieldTimer as Timer } from "../../../../src/shared/lib/mobile-delivery";
import { isTabletDevice } from "../tabletDevice";
import { Label, useColors } from "../theme";
export function FieldTimer({ timer }: { timer: Timer }) {
  const colors = useColors();
  const [remaining, setRemaining] = useState(() => Date.parse(timer.ends) - Date.parse(timer.now));
  useEffect(() => {
    const offset = Date.parse(timer.now) - Date.now(),
      end = Date.parse(timer.ends);
    const tick = () => setRemaining(end - (Date.now() + offset));
    let clock: ReturnType<typeof setInterval> | undefined;
    function start() {
      clearInterval(clock);
      tick();
      if (AppState.currentState === "active") clock = setInterval(tick, 1000);
    }
    start();
    const sub = AppState.addEventListener("change", start);
    return () => {
      clearInterval(clock);
      sub.remove();
    };
  }, [timer.ends, timer.now]);
  const seconds = Math.ceil(remaining / 1000);
  const value = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  if (isTabletDevice)
    return (
      <View
        style={{
          alignSelf: "flex-start",
          borderLeftColor: colors.orange,
          borderLeftWidth: 3,
          paddingLeft: 12,
          gap: 4,
        }}
      >
        {seconds > 0 && (
          <Label kind="label" color={colors.muted}>
            {timer.left}
          </Label>
        )}
        <Label kind="title" accessibilityRole="timer" style={{ fontVariant: ["tabular-nums"] }}>
          {seconds > 0 ? value : timer.done}
        </Label>
      </View>
    );
  return <Label>{seconds > 0 ? `${timer.left} ${value}` : timer.done}</Label>;
}
export function useJudgeUpdates(path: string, focused: boolean, refresh: () => void) {
  useEffect(() => {
    if (!focused || !/^\/admin\/the-games\/[^/]+\/juez(?:\?|$)/.test(path)) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    function resume() {
      clearInterval(timer);
      if (AppState.currentState === "active") timer = setInterval(refresh, 10000);
    }
    resume();
    const sub = AppState.addEventListener("change", resume);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [path, focused, refresh]);
}
