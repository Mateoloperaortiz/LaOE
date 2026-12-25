import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type {
  SPORT_MATCH_ACTIONS,
  SportMatch,
  SportScore,
} from "../../../../src/shared/sport-match";
import { ApiError, errorMessage, request } from "../api";
import { onForeground } from "../appState";
import { tList } from "../copy";
import { prepareMatchFollow } from "./surfaces";
import { sportsEndpoint } from "./useSportsSession";

const hasStatus = (e: unknown, statuses: number[]) =>
  e instanceof ApiError && statuses.includes(e.status);

const refreshEvery = { scheduled: 60_000, live: 12_000, final: null };

type MatchAction = (typeof SPORT_MATCH_ACTIONS)[number];
type EditorAction = Extract<MatchAction, "score" | "finish">;

export type SportsFeed = ReturnType<typeof useSportsFeed>;

/** El calendario, o un partido si llega `id`: lo mantiene al día y manda los cambios de a uno. */
export function useSportsFeed(id: string | undefined, focused: boolean, sync: () => void) {
  const [items, setItems] = useState<SportMatch[] | null>(null);
  const [match, setMatch] = useState<SportMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editor, setEditor] = useState<{ match: SportMatch; action: EditorAction } | null>(null);
  const seenVersion = useRef<number | null>(null);
  const active = useRef(false);
  const mutating = useRef(false);
  const controller = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    if (!active.current || mutating.current || AppState.currentState !== "active") return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    const { signal } = next;
    try {
      if (id) {
        const data = await request<{ match: SportMatch }>(
          `${sportsEndpoint}?id=${encodeURIComponent(id)}`,
          { signal },
        );
        if (signal.aborted) return;
        setMatch(data.match);
        if (data.match.following && seenVersion.current !== data.match.version) sync();
        seenVersion.current = data.match.version;
      } else {
        const data = await request<{ matches: SportMatch[] }>(sportsEndpoint, { signal });
        if (signal.aborted) return;
        setItems(data.matches);
      }
      setReadError(null);
    } catch (e) {
      if (signal.aborted) return;
      if (hasStatus(e, [403, 404, 428])) {
        setItems(null);
        setMatch(null);
        setEditor(null);
      }
      setReadError(errorMessage(e));
    } finally {
      if (!signal.aborted) setRefreshing(false);
    }
  }, [id, sync]);

  const refreshInterval = refreshEvery[match?.status ?? "scheduled"];
  useEffect(() => {
    active.current = focused;
    if (!focused) return;
    void reload();
    const unsubscribe = onForeground(reload);
    const timer =
      refreshInterval === null ? null : setInterval(() => void reload(), refreshInterval);
    return () => {
      active.current = false;
      controller.current?.abort();
      unsubscribe();
      if (timer !== null) clearInterval(timer);
    };
  }, [refreshInterval, focused, reload]);

  async function send(action: MatchAction, source: SportMatch, score?: SportScore) {
    if (mutating.current) return;
    controller.current?.abort();
    mutating.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await request<{ match: SportMatch }>(sportsEndpoint, {
        method: "POST",
        body: { id: source.id, version: source.version, action, ...(score && { score }) },
      });
      if (active.current) {
        setMatch(data.match);
        setEditor(null);
      }
      if (action === "follow" && !(await prepareMatchFollow(source.id)) && active.current)
        setError(tList("T-5227")[3]);
      sync();
    } catch (e) {
      if (active.current) {
        setError(errorMessage(e));
        if (hasStatus(e, [403, 404, 409, 428])) setEditor(null);
      }
    } finally {
      mutating.current = false;
      setBusy(false);
      setRefreshing(false);
      if (active.current) void reload();
    }
  }
  function refresh() {
    setError(null);
    setRefreshing(true);
    void reload();
  }
  function closeEditor() {
    setEditor(null);
    setError(null);
  }
  return {
    items,
    match,
    message: error ?? readError,
    busy,
    refreshing,
    editor,
    edit: (source: SportMatch, action: EditorAction) => setEditor({ match: source, action }),
    closeEditor,
    refresh,
    send,
  };
}
