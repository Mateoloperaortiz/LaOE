import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { ApiError, origin, request } from "../api";
import { t, tList } from "../copy";
import { QRReader } from "../Scanner";
import { isTabletDevice } from "../tabletDevice";
import { Button, Card, ErrorText, Label } from "../theme";
import { Field } from "./controls";
import {
  changeQueue,
  flushQueue,
  looksLikeCarnet,
  RETRY_DELAYS,
  type ScanResult,
  submitHostScan,
} from "./hostQueue";
import { hostStorage } from "./hostStorage";
import { TabletWorkArea } from "./TabletWorkArea";
import type { HostPanelData } from "./types";

export function HostView({
  data,
  open,
  reload,
}: {
  data: HostPanelData;
  open: (href: string) => void;
  reload: () => void;
}) {
  const { operatorId, occasionId } = data;
  const focused = useIsFocused();
  const rejectionId = useRef(0);
  const refresh = useRef(reload);
  refresh.current = reload;
  const [q, setQ] = useState(data.q);
  const [pending, setPending] = useState(0),
    [working, setWorking] = useState(false),
    [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<ScanResult | null>(null),
    [rejected, setRejected] = useState<{ id: number; message: string }[]>([]);
  const connect = useRef<null | {
    scan: (token: string) => Promise<void>;
    flush: () => Promise<void>;
  }>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!focused) {
      setReady(false);
      return;
    }
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let flushing = false,
      scanning = false,
      attempt = 0;
    const scope = JSON.stringify([origin, operatorId, occasionId]);
    let storage: Awaited<ReturnType<typeof hostStorage>>;
    const active = () => !abort.signal.aborted;
    const send = (token: string, queued: boolean) =>
      request<ScanResult>("/api/mobile/field/scan", {
        method: "POST",
        body: { operatorId, occasionId, token, queued },
        signal: abort.signal,
      });
    const queuedMessage = (index: number, n: number) =>
      tList("T-5007")[index].replace("{n}", String(n));
    function later() {
      if (!active() || timer) return;
      timer = setTimeout(
        () => {
          timer = undefined;
          void flush();
        },
        RETRY_DELAYS[Math.min(attempt++, RETRY_DELAYS.length - 1)],
      );
    }
    function clearTimer() {
      if (timer) clearTimeout(timer);
      timer = undefined;
    }
    async function flush() {
      if (!active() || flushing || !storage || AppState.currentState === "background") return;
      flushing = true;
      clearTimer();
      let successful = 0;
      try {
        const list = await changeQueue(storage.id, storage.store.read);
        if (!active() || !list.length) return;
        setWorking(true);
        await flushQueue(
          storage.id,
          storage.store,
          (token) => send(token, true),
          abort.signal,
          (r, at) => {
            if (r.ok) {
              successful++;
              setFeedback(r);
            } else {
              const hour = new Intl.DateTimeFormat("es-CO", {
                timeZone: "America/Bogota",
                timeStyle: "short",
              }).format(at);
              const item = {
                id: ++rejectionId.current,
                message: `${tList("T-5222")[2].replace("{hora}", hour)} · ${r.message}`,
              };
              setRejected((old) => [...old, item].slice(-300));
            }
            setPending((n) => Math.max(0, n - 1));
          },
        );
        if (successful > 1 && active())
          setFeedback({ ok: true, message: tList("T-5221")[2].replace("{n}", String(successful)) });
        if (successful > 0 && active()) refresh.current();
        attempt = 0;
      } catch (error) {
        if (active()) {
          if (error instanceof ApiError && error.status < 500) {
            setFeedback({ ok: false, message: error.message });
          } else later();
        }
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
        if (outcome.kind === "result") {
          setFeedback(outcome.result);
          if (outcome.result.ok) refresh.current();
        } else if (outcome.kind === "full") {
          setFeedback({ ok: false, message: t("T-3251") });
        } else if (outcome.kind === "queued") {
          if (outcome.error instanceof ApiError && outcome.error.status < 500) {
            setFeedback({ ok: false, message: outcome.error.message });
            if ([401, 403, 404, 428].includes(outcome.error.status)) refresh.current();
          } else {
            setFeedback({ ok: true, message: queuedMessage(0, outcome.count) });
            later();
          }
        }
      } catch (error) {
        if (active())
          setFeedback({
            ok: false,
            message: error instanceof ApiError ? error.message : t("T-3251"),
          });
      } finally {
        scanning = false;
        if (active()) setSending(false);
      }
    }
    async function initialize() {
      try {
        storage = await hostStorage(scope);
        const list = await changeQueue(storage.id, storage.store.read);
        if (!active()) return;
        connect.current = { scan, flush };
        setReady(true);
        setPending(list.length);
        void flush();
      } catch {
        if (active()) setFeedback({ ok: false, message: t("T-3251") });
      }
    }
    void initialize();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") {
        attempt = 0;
        void flush();
      } else clearTimer();
    });
    return () => {
      abort.abort();
      clearTimer();
      sub.remove();
      connect.current = null;
    };
  }, [occasionId, operatorId, focused]);
  const base = `/admin/ocasiones/${data.occasionId}/anfitrion`;
  const reader = (
    <Card>
      {isTabletDevice && <Label kind="section">{tList("T-616")[0]}</Label>}
      {data.canRegister ? (
        <QRReader
          station={isTabletDevice}
          disabled={!ready || sending}
          labels={{
            buttons: tList("T-616"),
            cameraError: t("T-617"),
            photoError: t("T-3256"),
            noCode: t("T-618"),
            invalid: t("T-618"),
          }}
          accept={(token) => {
            if (!looksLikeCarnet(token) || !connect.current) return false;
            void connect.current.scan(token);
            return true;
          }}
        />
      ) : (
        <Label>{t("T-620")}</Label>
      )}
      {feedback?.ok ? (
        <Label accessibilityLiveRegion="polite">{feedback.message}</Label>
      ) : (
        <ErrorText text={feedback?.message ?? null} />
      )}
      {pending > 0 && (
        <>
          <Label>{tList("T-5007")[1].replace("{n}", String(pending))}</Label>
          <Button
            secondary
            busy={working}
            label={tList("T-5221")[working ? 1 : 0]}
            onPress={() => void connect.current?.flush()}
          />
        </>
      )}
      {rejected.length > 0 && (
        <>
          <Label kind="card">{tList("T-5222")[0]}</Label>
          {rejected.map((m) => (
            <Label key={m.id}>{m.message}</Label>
          ))}
          <Button secondary label={tList("T-5222")[1]} onPress={() => setRejected([])} />
        </>
      )}
    </Card>
  );
  const search = data.canRegister && (
    <Card>
      {isTabletDevice && <Label kind="section">{tList("T-598")[0]}</Label>}
      <Field label={t("T-599")} value={q} change={setQ} limit={160} />
      <Button
        secondary
        label={t("T-250")}
        onPress={() => open(q.trim() ? `${base}?q=${encodeURIComponent(q.trim())}` : base)}
      />
    </Card>
  );
  if (isTabletDevice) return <TabletWorkArea first={reader} second={search} firstShare={0.52} />;
  return (
    <View style={{ gap: 12, marginVertical: 8 }}>
      {reader}
      {search}
    </View>
  );
}
