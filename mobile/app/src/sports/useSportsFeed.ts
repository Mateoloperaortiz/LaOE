import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { SportMatch, SportScore } from "../../../../src/shared/sport-match";
import { ApiError, request } from "../api";
import { t, tList } from "../copy";
import { sportsEndpoint } from "./feed";
import { prepareMatchFollow } from "./surfaces";

const messageOf = (e: unknown) => (e instanceof Error ? e.message : t("T-033"));
const hasStatus = (e: unknown, statuses: number[]) =>
  e instanceof ApiError && statuses.includes(e.status);

const refreshEvery = { scheduled: 60_000, live: 12_000, final: null };

export type SendMatch = (action: string, source: SportMatch, score?: SportScore) => Promise<void>;
export type SportsFeed = ReturnType<typeof useSportsFeed>;

/** El calendario, o un partido si llega `id`: lo mantiene al día y manda los cambios de a uno. */
export function useSportsFeed(id: string | undefined, focused: boolean, sync: () => void) {
  const [items, setItems] = useState<SportMatch[] | null>(null);
  const [match, setMatch] = useState<SportMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editor, setEditor] = useState<{ match: SportMatch; finish: boolean } | null>(null);
  const seenVersion = useRef<number | null>(null);
  const active = useRef(false);
  const mutation = useRef(false);
  const ctrl = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    if (!active.current || mutation.current || AppState.currentState !== "active") return;
    ctrl.current?.abort();
    const req = new AbortController();
    ctrl.current = req;
    const { signal } = req;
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
      setReadError(messageOf(e));
    } finally {
      if (!signal.aborted) setRefreshing(false);
    }
  }, [id, sync]);

  const refreshInterval = refreshEvery[match?.status ?? "scheduled"];
  useEffect(() => {
    active.current = focused;
    if (!focused) return;
    void reload();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void reload();
    });
    const timer =
      refreshInterval === null ? null : setInterval(() => void reload(), refreshInterval);
    return () => {
      active.current = false;
      ctrl.current?.abort();
      sub.remove();
      if (timer !== null) clearInterval(timer);
    };
  }, [refreshInterval, focused, reload]);

  const send: SendMatch = async (action, source, score) => {
    if (mutation.current) return;
    ctrl.current?.abort();
    mutation.current = true;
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
        setError(messageOf(e));
        if (hasStatus(e, [403, 404, 409, 428])) setEditor(null);
      }
    } finally {
      mutation.current = false;
      setBusy(false);
      setRefreshing(false);
      if (active.current) void reload();
    }
  };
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
    edit: (source: SportMatch, finish: boolean) => setEditor({ match: source, finish }),
    closeEditor,
    refresh,
    send,
  };
}
