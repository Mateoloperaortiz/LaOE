import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { ApiError, origin, request } from "../api";
import { onForeground } from "../appState";
import { t, tList } from "../copy";
import {
  changeQueue,
  flushQueue,
  RETRY_DELAYS,
  type ScanResult,
  submitHostScan,
} from "./hostQueue";
import { hostStorage } from "./hostStorage";
import type { HostPanelData } from "./types";

type Outcome = Awaited<ReturnType<typeof submitHostScan>>;

const refused = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status < 500;

export const countText = (code: string, index: number, count: number) =>
  tList(code)[index].replace("{n}", String(count));

function rejectionText(message: string, at: number) {
  const hour = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    timeStyle: "short",
  }).format(at);
  return `${tList("T-5222")[2].replace("{hora}", hour)} · ${message}`;
}

function scanReply(outcome: Outcome): ScanResult | null {
  if (outcome.kind === "result") return outcome.result;
  if (outcome.kind === "full") return { ok: false, message: t("T-3251") };
  if (outcome.kind === "flushed") return null;
  return refused(outcome.error)
    ? { ok: false, message: outcome.error.message }
    : { ok: true, message: countText("T-5007", 0, outcome.count) };
}

function retryTimer(run: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  return {
    later() {
      if (timer) return;
      timer = setTimeout(
        () => {
          timer = undefined;
          run();
        },
        RETRY_DELAYS[Math.min(attempt++, RETRY_DELAYS.length - 1)],
      );
    },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
    },
    reset() {
      attempt = 0;
    },
  };
}

/** Lee carnés y guarda los que no alcanzan a salir para mandarlos cuando vuelva la red. */
export function useHostReader({ operatorId, occasionId }: HostPanelData, reload: () => void) {
  const focused = useIsFocused();
  const refresh = useRef(reload);
  refresh.current = reload;
  const rejectionId = useRef(0);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(0);
  const [working, setWorking] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<ScanResult | null>(null);
  const [rejected, setRejected] = useState<{ id: number; message: string }[]>([]);
  const activeReader = useRef<null | {
    scan: (token: string) => Promise<void>;
    flush: () => Promise<void>;
  }>(null);
  useEffect(() => {
    if (!focused) {
      setReady(false);
      return;
    }
    const abort = new AbortController();
    const active = () => !abort.signal.aborted;
    const retry = retryTimer(() => void flush());
    let flushing = false;
    let scanning = false;
    let storage: Awaited<ReturnType<typeof hostStorage>>;
    const send = (token: string, queued: boolean) =>
      request<ScanResult>("/api/mobile/field/scan", {
        method: "POST",
        body: { operatorId, occasionId, token, queued },
        signal: abort.signal,
      });
    async function sendPending() {
      let successful = 0;
      await flushQueue(
        storage.id,
        storage.store,
        (token) => send(token, true),
        abort.signal,
        (result, at) => {
          if (result.ok) {
            successful++;
            setFeedback(result);
          } else {
            const item = { id: ++rejectionId.current, message: rejectionText(result.message, at) };
            setRejected((old) => [...old, item].slice(-300));
          }
          setPending((n) => Math.max(0, n - 1));
        },
      );
      if (!successful || !active()) return;
      if (successful > 1) setFeedback({ ok: true, message: countText("T-5221", 2, successful) });
      refresh.current();
    }
    async function flush() {
      if (!active() || flushing || !storage || AppState.currentState === "background") return;
      flushing = true;
      retry.cancel();
      try {
        const list = await changeQueue(storage.id, storage.store.read);
        if (!active() || !list.length) return;
        setWorking(true);
        await sendPending();
        retry.reset();
      } catch (error) {
        if (!active()) return;
        if (refused(error)) setFeedback({ ok: false, message: error.message });
        else retry.later();
      } finally {
        flushing = false;
        if (active()) setWorking(false);
      }
    }
    async function scan(token: string) {
      if (scanning || !active()) return;
      scanning = true;
      setSending(true);
      setFeedback(null);
      try {
        const outcome = await submitHostScan(
          storage.id,
          storage.store,
          token,
          Date.now(),
          abort.signal,
          (queued) => send(token, queued),
        );
        if (!active()) return;
        setPending(outcome.count);
        const reply = scanReply(outcome);
        if (reply) setFeedback(reply);
        if (outcome.kind === "result" && outcome.result.ok) refresh.current();
        if (outcome.kind === "queued") {
          if (!refused(outcome.error)) retry.later();
          else if ([401, 403, 404, 428].includes(outcome.error.status)) refresh.current();
        }
      } catch (error) {
        const message = error instanceof ApiError ? error.message : t("T-3251");
        if (active()) setFeedback({ ok: false, message });
      } finally {
        scanning = false;
        if (active()) setSending(false);
      }
    }
    async function initialize() {
      try {
        storage = await hostStorage(JSON.stringify([origin, operatorId, occasionId]));
        const list = await changeQueue(storage.id, storage.store.read);
        if (!active()) return;
        activeReader.current = { scan, flush };
        setReady(true);
        setPending(list.length);
        void flush();
      } catch {
        if (active()) setFeedback({ ok: false, message: t("T-3251") });
      }
    }
    void initialize();
    const unsubscribe = onForeground(() => {
      retry.reset();
      void flush();
    }, retry.cancel);
    return () => {
      abort.abort();
      retry.cancel();
      unsubscribe();
      activeReader.current = null;
    };
  }, [occasionId, operatorId, focused]);
  return {
    scan(token: string) {
      if (!activeReader.current) return false;
      void activeReader.current.scan(token);
      return true;
    },
    flush: () => void activeReader.current?.flush(),
    enabled: ready && !sending,
    pending,
    working,
    feedback,
    rejected,
    clearRejected: () => setRejected([]),
  };
}
