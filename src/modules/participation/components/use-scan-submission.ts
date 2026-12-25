"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  createOfflineQueueRunner,
  type FlushResult,
  type OfflineQueueRunner,
  parseQueue,
  type QueuedScan,
  type QueueStorage,
  type RejectedScan,
  submitScan,
} from "./offline-queue";
import type { ScanResult, ScanState } from "./scan-loop";

export type QueueLabels = {
  /** Sin señal o con mala señal (ADR-182): la lectura quedó pendiente en la cola de este teléfono. */
  queued: string;
  /** Cuántos esperan para subir, con `{n}`. */
  pending: string;
  /** Botón para reintentar la subida de la cola ahora mismo. */
  retry: string;
  /** Etiqueta mientras la cola se está subiendo. */
  retrying: string;
  /** Confirmación cuando suben varias lecturas pendientes, con `{n}`. */
  uploaded: string;
  /** Título del aviso cuando la casa rechaza lecturas que venían en la cola. */
  rejectedTitle: string;
  /** Botón para cerrar el aviso de rechazos de la cola. */
  dismissRejected: string;
  /** Hora en que se escaneó una lectura rechazada de la cola, con `{hora}`. */
  scannedAt: string;
};

/** Dónde se guarda lo escaneado sin señal y con qué textos se muestra. */
export type OfflineQueue = { key: string; labels: QueueLabels };

function createLocalQueueStorage(key: string): QueueStorage {
  return {
    read: () => {
      try {
        return parseQueue(window.localStorage.getItem(key));
      } catch {
        return [];
      }
    },
    write: (queue: QueuedScan[]) => {
      try {
        if (queue.length === 0) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, JSON.stringify(queue));
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Un aviso de «pendiente» que ya subió pasa a contar cómo terminó; lo demás queda como estaba. */
function afterFlush(current: ScanState, result: FlushResult, uploadedText: string): ScanState {
  if (current.kind !== "queued" || result.pending > 0) return current;
  if (result.uploaded === 1 && result.lastAcceptedMessage) {
    return { kind: "result", ok: true, message: result.lastAcceptedMessage };
  }
  if (result.uploaded > 0) {
    const message = uploadedText.replace("{n}", String(result.uploaded));
    return { kind: "result", ok: true, message };
  }
  return result.rejected.length > 0 ? { kind: "idle" } : current;
}

type Options = {
  onScan: (token: string) => Promise<ScanResult>;
  scanError: string;
  /** Sin cola no se guarda nada. */
  offline: OfflineQueue | undefined;
};

/**
 * El envío de las lecturas y su cola sin señal (ADR-182): sube lo guardado al montar, al volver la
 * red y al volver a la pestaña.
 */
export function useScanSubmission({ onScan, scanError, offline }: Options) {
  const router = useRouter();
  const [state, setState] = useState<ScanState>({ kind: "idle" });
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [rejections, setRejections] = useState<RejectedScan[]>([]);
  const runner = useRef<OfflineQueueRunner | null>(null);

  // La acción y los textos van por referencia: refrescar la pantalla no debe reiniciar la cola.
  const latest = useRef({ onScan, offline });
  useEffect(() => {
    latest.current = { onScan, offline };
  });
  const offlineKey = offline?.key;

  useEffect(() => {
    if (!offlineKey) return;
    const storage = createLocalQueueStorage(offlineKey);
    const queueRunner = createOfflineQueueRunner({
      storage,
      isOnline: () => navigator.onLine,
      send: (token) => latest.current.onScan(token),
      rethrow: unstable_rethrow,
      onPendingChange: setPending,
      onSyncingChange: setSyncing,
      onFlushed: (result) => {
        if (result.rejected.length > 0) {
          setRejections((current) => [...current, ...result.rejected]);
        }
        if (result.uploaded > 0) router.refresh();
        const labels = latest.current.offline?.labels;
        if (labels) setState((current) => afterFlush(current, result, labels.uploaded));
      },
    });
    runner.current = queueRunner;
    setPending(storage.read().length);
    const flush = () => void queueRunner.flush({ resetBackoff: true });
    const onVisibility = () => {
      if (document.visibilityState === "visible") flush();
    };
    flush();
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      queueRunner.stop();
      runner.current = null;
    };
  }, [offlineKey, router]);

  const retry = () => void runner.current?.flush({ resetBackoff: true });

  async function submit(token: string) {
    const queue = offline
      ? { storage: createLocalQueueStorage(offline.key), queuedText: offline.labels.queued }
      : null;
    if (!queue || navigator.onLine) setState({ kind: "busy" });
    const outcome = await submitScan({
      token,
      now: Date.now(),
      isOnline: navigator.onLine,
      send: (value) => latest.current.onScan(value),
      rethrow: unstable_rethrow,
      scanError,
      queue,
    });
    setPending(outcome.pending);
    setState(outcome.state);
    if (outcome.shouldRefresh) router.refresh();
    if (outcome.shouldScheduleRetry) runner.current?.scheduleRetry();
    if (outcome.shouldFlush) retry();
  }

  return {
    state,
    setState,
    pending,
    syncing,
    rejections,
    dismissRejections: () => setRejections([]),
    submit,
    retry,
  };
}
