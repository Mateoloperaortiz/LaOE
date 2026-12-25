import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { ConsoleLive, ConsolePanelData } from "../../../../src/shared/lib/mobile-logistics";
import { ApiError, request } from "../api";

export type LiveConsole = ReturnType<typeof useLiveConsole>;

function fingerprint(d: ConsoleLive) {
  return JSON.stringify([
    d.counts,
    d.recent.map((r) => r.id),
    d.polls.map((p) => [p.id, p.status]),
  ]);
}

/** Consulta la ocasión cada cuatro segundos mientras la consola está a la vista. */
export function useLiveConsole(
  data: ConsolePanelData,
  callbacks: { changed: () => void; denied: () => void },
) {
  const focused = useIsFocused();
  const [live, setLive] = useState(data.live);
  const [received, setReceived] = useState(Date.now);
  const [now, setNow] = useState(Date.now);
  const [valid, setValid] = useState(true);
  const notify = useRef(callbacks);
  notify.current = callbacks;
  const known = useRef(fingerprint(data.live));
  useEffect(() => {
    if (!focused) {
      setValid(false);
      return;
    }
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const stop = () => {
      controller?.abort();
      clearTimeout(timer);
    };
    function receive(value: ConsoleLive) {
      const arrived = Date.now();
      setLive(value);
      setReceived(arrived);
      setNow(arrived);
      setValid(true);
      const signature = fingerprint(value);
      if (signature === known.current) return;
      known.current = signature;
      notify.current.changed();
    }
    async function poll() {
      if (cancelled || AppState.currentState === "background") return;
      const run = new AbortController();
      controller = run;
      try {
        const value = await request<ConsoleLive>(
          `/api/mobile/field/live?occasion=${encodeURIComponent(data.id)}`,
          { signal: run.signal },
        );
        if (!run.signal.aborted) receive(value);
      } catch (error) {
        if (!run.signal.aborted && error instanceof ApiError) {
          setValid(false);
          if ([401, 403, 404, 428].includes(error.status)) {
            run.abort();
            notify.current.denied();
          }
        }
      } finally {
        if (!run.signal.aborted && !cancelled) timer = setTimeout(poll, 4000);
      }
    }
    const interval = setInterval(() => setNow(Date.now()), 1000);
    const subscription = AppState.addEventListener("change", (s) => {
      stop();
      if (s === "active") void poll();
      else setValid(false);
    });
    void poll();
    return () => {
      cancelled = true;
      stop();
      clearInterval(interval);
      subscription.remove();
    };
  }, [data.id, focused]);
  const seconds = live.code
    ? Math.max(0, live.code.secondsLeft - Math.floor((now - received) / 1000))
    : null;
  return { live, seconds, current: valid && seconds !== 0 };
}
