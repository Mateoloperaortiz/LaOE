import { COLOR_WATCH_MS } from "@domain/participation/color-engine";
import type {
  ColorResult,
  ColorRoundResult,
  ColorRunView,
  HslColor,
} from "@domain/participation/color-types";
import { useIsFocused } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { t } from "../copy";
import { colorError } from "./errors";
import { useGame } from "./game";
import { watchClock } from "./watchClock";

const initialMix: HslColor = { h: 180, s: 50, l: 50 };

type Phase =
  | { kind: "ready" }
  | { kind: "finished"; run: ColorRunView }
  | { kind: "result"; run: ColorRunView; last: ColorRoundResult }
  | { kind: "watch"; target: HslColor }
  | { kind: "mix"; run: ColorRunView };
export type ColorGameState = ReturnType<typeof useColorGame>;

function phaseOf(run: ColorRunView | null | undefined, unseen: HslColor | null): Phase {
  if (!run || run.status === "EXPIRED") return { kind: "ready" };
  if (run.status === "FINISHED") return { kind: "finished", run };
  const last = run.results.at(-1);
  if (last?.round === run.round) return { kind: "result", run, last };
  return unseen ? { kind: "watch", target: unseen } : { kind: "mix", run };
}

/** Segundos que faltan de `key`. Al salir de la app el reloj se pausa y al volver sigue donde iba. */
function useWatch(key: string | null) {
  const focused = useIsFocused();
  const clockRef = useRef<{ key: string; clock: ReturnType<typeof watchClock> } | null>(null);
  const [watched, setWatched] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(COLOR_WATCH_MS / 1000);
  useEffect(() => {
    if (!key || !focused) return;
    if (clockRef.current?.key !== key)
      clockRef.current = { key, clock: watchClock(COLOR_WATCH_MS) };
    const { clock } = clockRef.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function tick() {
      const remaining = clock.left(Date.now());
      setSeconds(Math.ceil(remaining / 1000));
      if (remaining === 0) {
        setWatched(key);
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
  }, [key, focused]);
  return { seconds, watched: watched === key };
}

export function useColorGame(onSessionExpired: () => void) {
  const c = useGame("color", onSessionExpired);
  const [revealed, setRevealed] = useState<{ key: string; color: HslColor } | null>(null);
  const [done, setDone] = useState<ColorRunView | null>(null);
  const [mix, setMix] = useState<{ round: string | null; color: HslColor }>({
    round: null,
    color: initialMix,
  });
  const run = c.day?.open ?? (done?.day === c.day?.day ? done : null) ?? c.day?.credited;
  const current = run ? `${run.id}:${run.round}` : null;
  const fromServer = run?.target;
  useEffect(() => {
    if (current && fromServer) setRevealed({ key: current, color: fromServer });
  }, [current, fromServer]);
  const target = fromServer ?? (revealed?.key === current ? revealed?.color : null) ?? null;
  const { seconds, watched } = useWatch(target ? current : null);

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
  return {
    controller: c,
    locked: c.locked || c.day?.availability !== "AVAILABLE",
    phase: phaseOf(run, watched ? null : target),
    seconds,
    answer: mix.round === current ? mix.color : initialMix,
    setAnswer: (color: HslColor) => setMix({ round: current, color }),
    act,
  };
}
