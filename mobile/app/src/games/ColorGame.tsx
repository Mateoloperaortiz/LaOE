import {
  COLOR_POINT_THRESHOLDS,
  COLOR_ROUNDS,
  COLOR_WATCH_MS,
} from "@domain/participation/color-engine";
import type {
  ColorResult,
  ColorRoundResult,
  ColorRunView,
  HslColor,
} from "@domain/participation/color-types";
import Slider from "@react-native-community/slider";
import { useIsFocused } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { t, tList } from "../copy";
import { isTabletDevice } from "../tabletDevice";
import { useColors } from "../theme";
import { colorError } from "./errors";
import { Button, type GameProps, GameWorkspace, Label, reward, Stage, useGame } from "./game";
import { watchClock } from "./watchClock";

const channels = ["h", "s", "l"] as const;
const initialMix: HslColor = { h: 180, s: 50, l: 50 };
const format = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
function Swatch({ color, label, small }: { color: HslColor; label: string; small?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flex: small ? 1 : undefined, gap: 6 }}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        style={{
          height: small ? (isTabletDevice ? 92 : 66) : isTabletDevice ? 235 : 160,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: `hsl(${color.h}, ${color.s}%, ${color.l}%)`,
        }}
      />
      {small && <Label muted>{label}</Label>}
    </View>
  );
}
function Comparison({ result }: { result: ColorRoundResult }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Swatch small color={result.target} label={t("T-3509")} />
      <Swatch small color={result.answer} label={t("T-3503")} />
    </View>
  );
}

export function ColorGame({ onSessionExpired }: GameProps) {
  const c = useGame("color", onSessionExpired);
  const focused = useIsFocused();
  const clockRef = useRef<{ key: string; clock: ReturnType<typeof watchClock> } | null>(null);
  const [revealed, setRevealed] = useState<{ key: string; color: HslColor } | null>(null);
  const colors = useColors();
  const [done, setDone] = useState<ColorRunView | null>(null);

  const [watched, setWatched] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(COLOR_WATCH_MS / 1000);
  const run = c.day?.open ?? (done?.day === c.day?.day ? done : null) ?? c.day?.credited;
  const current = run ? `${run.id}:${run.round}` : null;
  const fromServer = run?.target;
  useEffect(() => {
    if (current && fromServer) setRevealed({ key: current, color: fromServer });
  }, [current, fromServer]);
  const target = fromServer ?? (revealed?.key === current ? revealed?.color : null);
  const watchKey = target ? current : null;
  const last = run?.results.at(-1);
  const isFinished = run?.status === "FINISHED";
  const isReady = !run || run.status === "EXPIRED";
  const isResult = !isFinished && !!last && last.round === run?.round;
  const isWatch = !!watchKey && watched !== watchKey && !isResult && !isFinished;
  const locked = c.busy || !!c.retry || c.day?.availability !== "AVAILABLE";
  const labels = tList("T-3506");
  const [mix, setMix] = useState<{ round: string | null; color: HslColor }>({
    round: null,
    color: initialMix,
  });
  const answer = mix.round === current ? mix.color : initialMix;
  useEffect(() => {
    if (!watchKey || !focused) return;
    if (clockRef.current?.key !== watchKey)
      clockRef.current = { key: watchKey, clock: watchClock(COLOR_WATCH_MS) };
    const clock = clockRef.current.clock;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function tick() {
      const remaining = clock.left(Date.now());
      setSeconds(Math.ceil(remaining / 1000));
      if (remaining === 0) {
        setWatched(watchKey);
        return;
      }
      timer = setTimeout(tick, remaining % 1000 || 1000);
    }
    function pause() {
      clearTimeout(timer);
      clock.hidden(Date.now());
    }
    function resume() {
      clearTimeout(timer);
      clock.visible(Date.now());
      tick();
    }
    if (AppState.currentState === "active") resume();
    const sub = AppState.addEventListener("change", (state) =>
      state === "active" ? resume() : pause(),
    );
    return () => {
      pause();
      sub.remove();
    };
  }, [watchKey, focused]);

  function act(command: "start" | "next" | "submit", input: object) {
    c.send<ColorResult>(command, { ...input, requestId: randomUUID() }, (result) => {
      if (!result.ok) {
        c.setMessage(t(colorError[result.reason]));
        return;
      }
      const next = result.run;
      const finished = next.status === "FINISHED";
      setDone(finished ? next : null);
      c.setDay(
        (day) =>
          day && {
            ...day,
            serverNow: result.serverNow,
            open: finished ? null : next,
            best: finished ? Math.max(day.best, next.average ?? 0) : day.best,
            credited: finished && next.points > 0 ? next : day.credited,
          },
      );
      if (!next.target && next.watchUntil && next.results.length < next.round)
        c.setMessage(t("T-3547"));
    });
  }
  let visual: ReactNode;
  let controls: ReactNode;
  if (isReady) {
    visual = (
      <>
        <Label variant="heading">{t("T-3496")}</Label>
        <Label>{t("T-3497")}</Label>
      </>
    );
    controls = <Button disabled={locked} label={t("T-3498")} onPress={() => act("start", {})} />;
  } else if (isFinished && run) {
    visual = (
      <>
        <Label variant="heading">{t("T-3514")}</Label>
        <Label>{t("T-3526", { n: format.format(run.average ?? 0) })}</Label>
        <Label>{run.points > 0 ? t("T-3523", { premio: reward(run.points) }) : t("T-3548")}</Label>
        {run.results.map((result) => (
          <View key={result.round} style={{ gap: 6 }}>
            <Label>{t("T-3536", { ronda: result.round, n: format.format(result.accuracy) })}</Label>
            <Comparison result={result} />
          </View>
        ))}
      </>
    );
    controls = <Button label={t("T-3517")} disabled={locked} onPress={() => act("start", {})} />;
  } else if (isResult && last && run) {
    visual = (
      <>
        <Label variant="heading">{t("T-3510")}</Label>
        <Label>{t("T-3528", { n: run.round, total: COLOR_ROUNDS })}</Label>
        <Comparison result={last} />
      </>
    );
    controls = (
      <>
        <Label>{t("T-3511", { n: format.format(last.accuracy) })}</Label>
        <Button
          label={t("T-3513")}
          disabled={locked}
          onPress={() => act("next", { runId: run.id })}
        />
      </>
    );
  } else if (isWatch && target) {
    visual = (
      <>
        <Label variant="heading">{t("T-3500")}</Label>
        <Swatch color={target} label={t("T-3499")} />
      </>
    );
    controls = (
      <Label>
        {t("T-3527", { n: seconds })} · {t("T-3502")}
      </Label>
    );
  } else if (run) {
    visual = (
      <>
        <Label variant="heading">{t("T-3505")}</Label>
        <Label>{t("T-3530")}</Label>
        <Swatch color={answer} label={t("T-3503")} />
      </>
    );
    controls = (
      <>
        {channels.map((key, i) => (
          <View key={key}>
            <Label>
              {labels[i]} · {answer[key]}
              {key === "h" ? "°" : "%"}
            </Label>
            <Slider
              accessibilityLabel={labels[i]}
              minimumValue={0}
              maximumValue={key === "h" ? 360 : 100}
              step={1}
              value={answer[key]}
              disabled={locked}
              minimumTrackTintColor={colors.action}
              maximumTrackTintColor={colors.line}
              onValueChange={(value) =>
                setMix({ round: current, color: { ...answer, [key]: Math.round(value) } })
              }
            />
          </View>
        ))}
        <Button
          label={t("T-3508")}
          disabled={locked}
          onPress={() => act("submit", { runId: run.id, round: run.round, answer: { ...answer } })}
        />
      </>
    );
  }
  return (
    <Stage title={t("T-3487")} description={t("T-3493")} controller={c}>
      {c.day && (
        <GameWorkspace
          board={
            <>
              <Label muted>{t(c.day.credited ? "T-3524" : "T-3522")}</Label>
              {c.day.availability !== "AVAILABLE" && (
                <Label>{t(colorError[c.day.availability])}</Label>
              )}
              {visual}
            </>
          }
        >
          {controls}
          <Label variant="heading">{t("T-3534")}</Label>
          <Label muted>{tList("T-3535").join("\n")}</Label>
          {COLOR_POINT_THRESHOLDS.map(({ minAverage, points }) => (
            <Label key={minAverage}>
              {t("T-3539", { minimo: minAverage })} · {reward(points)}
            </Label>
          ))}
        </GameWorkspace>
      )}
    </Stage>
  );
}
