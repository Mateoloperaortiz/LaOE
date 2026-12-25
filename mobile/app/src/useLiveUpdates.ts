import { useEffect } from "react";
import { AppState } from "react-native";
import { ApiError, watchAssembly } from "./api";
import { everyWhileActive, onForeground } from "./appState";

export function useAssemblyUpdates(path: string, focused: boolean, refresh: () => void) {
  useEffect(() => {
    const id = /^\/app\/asamblea\/([a-z0-9-]{1,64})(?:\?|$)/.exec(path)?.[1];
    if (!id || !focused) return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: string | undefined;
    let backoff = 1000;
    const stop = () => {
      controller?.abort();
      controller = undefined;
      clearTimeout(timer);
    };
    const start = () => {
      stop();
      if (AppState.currentState !== "active") return;
      const run = new AbortController();
      controller = run;
      void watchAssembly(id, run.signal, (snapshot) => {
        if (run.signal.aborted) return;
        backoff = 1000;
        if (snapshot !== last) {
          last = snapshot;
          refresh();
        }
      })
        .catch((error) => {
          if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
            run.abort();
            refresh();
          }
        })
        .finally(() => {
          if (run.signal.aborted) return;
          timer = setTimeout(start, backoff);
          backoff = Math.min(30000, backoff * 2);
        });
    };
    start();
    const unsubscribe = onForeground(start, stop);
    return () => {
      stop();
      unsubscribe();
    };
  }, [path, focused, refresh]);
}

export function useJudgeUpdates(path: string, focused: boolean, refresh: () => void) {
  useEffect(() => {
    if (!focused || !/^\/admin\/the-games\/[^/]+\/juez(?:\?|$)/.test(path)) return;
    return everyWhileActive(refresh, 10_000);
  }, [path, focused, refresh]);
}
