import type { TodayColor } from "@domain/participation/color-types";
import type { TodayGame2048 } from "@domain/participation/game2048-types";
import type { TodayPanal } from "@domain/participation/panal-types";
import type { TodaySudoku } from "@domain/participation/sudoku-types";
import type { TodayWordle } from "@domain/participation/wordle-types";
import { useIsFocused } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, isRefusal, request } from "../api";
import { onForeground } from "../appState";
import { t } from "../copy";

interface GameDays {
  wordle: TodayWordle;
  panal: TodayPanal;
  "2048": TodayGame2048;
  sudoku: TodaySudoku;
  color: TodayColor;
}
export type GameSlug = keyof GameDays;

const failureText = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : t(fallback);

/** Pide el juego de nuevo cuando empieza el día siguiente. */
function useNextDay(startsAt: string | undefined, refresh: () => void) {
  useEffect(() => {
    if (!startsAt) return;
    const wait = Math.max(1000, Date.parse(startsAt) - Date.now());
    const timer = setTimeout(refresh, Math.min(2_147_483_647, wait));
    return () => clearTimeout(timer);
  }, [startsAt, refresh]);
}

export function useGame<G extends GameSlug>(game: G) {
  const focused = useIsFocused();
  const [day, setDay] = useState<GameDays[G] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const locked = useRef(false);
  const read = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const path = `/api/mobile/games/${game}`;

  const refresh = useCallback(async () => {
    if (locked.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setLoading(true);
    try {
      const next = await request<GameDays[G]>(path, { signal: controller.signal });
      if (alive.current && !controller.signal.aborted) {
        setDay(next);
        setRetry(null);
        setMessage("");
      }
    } catch (error) {
      if (alive.current && !controller.signal.aborted) setMessage(failureText(error, "T-033"));
    } finally {
      if (alive.current && !controller.signal.aborted) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      read.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!focused) return;
    void refresh();
    const unsubscribe = onForeground(refresh);
    return () => {
      read.current?.abort();
      unsubscribe();
    };
  }, [focused, refresh]);

  useNextDay(focused ? day?.nextAvailableAt : undefined, refresh);

  function send<R>(command: string, input: object, apply: (result: R) => void) {
    if (locked.current) return;
    locked.current = true;
    read.current?.abort();
    setLoading(false);
    setBusy(true);
    setRetry(null);
    setMessage("");
    void request<R>(path, { method: "POST", body: { command, input } })
      .then((result) => {
        if (alive.current) apply(result);
      })
      .catch((error: unknown) => {
        if (!alive.current) return;
        setMessage(failureText(error, "T-2662"));
        // Ante respuesta incierta se conserva el comando entero, incluido el UUID original.
        if (!isRefusal(error)) setRetry(() => () => send(command, input, apply));
      })
      .finally(() => {
        locked.current = false;
        if (alive.current) setBusy(false);
      });
  }
  const updateDay = (change: (day: GameDays[G]) => GameDays[G]) =>
    setDay((previous) => previous && change(previous));
  return {
    day,
    updateDay,
    busy,
    locked: busy || !!retry,
    loading,
    message,
    setMessage,
    retry,
    refresh,
    send,
  };
}

export function reward(n: number) {
  return t(n === 1 ? "T-3478" : "T-3479", { n });
}
