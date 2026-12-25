import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import type { SportMatch } from "../../../../src/shared/sport-match";
import { ApiError, request } from "../api";
import { clearSportsSurfaces, syncSportsSurfaces } from "./surfaces";

export const sportsEndpoint = "/api/mobile/sports";

// Un restablecimiento de sesión sin red conserva el calendario que ya recibió el teléfono.
export function useSportsSession(account: string | null | undefined) {
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    if (!account) {
      if (account === null) void clearSportsSurfaces().catch(() => {});
      return;
    }
    let controller: AbortController | undefined;
    const load = () => {
      if (AppState.currentState !== "active") return;
      controller?.abort();
      const next = new AbortController();
      controller = next;
      void request<{ matches: SportMatch[] }>(sportsEndpoint, { signal: next.signal })
        .then(({ matches }) => {
          if (!next.signal.aborted) return syncSportsSurfaces(matches);
        })
        .catch((error) => {
          if (
            !next.signal.aborted &&
            error instanceof ApiError &&
            [403, 428].includes(error.status)
          )
            void clearSportsSurfaces().catch(() => {});
        });
    };
    refresh.current = load;
    load();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => {
      controller?.abort();
      refresh.current = () => {};
      sub.remove();
    };
  }, [account]);
  return useCallback(() => refresh.current(), []);
}
