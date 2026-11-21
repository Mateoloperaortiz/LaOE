"use client";

import jsQR from "jsqr";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  createOfflineQueueRunner,
  formatQueuedScanTime,
  type OfflineQueueRunner,
  parseQueue,
  type QueuedScan,
  type QueueStorage,
  type RejectedScan,
  submitScan,
} from "./offline-queue";
import {
  createCamera,
  createStartGate,
  readPhoto,
  type ScanResult,
  type ScanState,
  startScanLoop,
} from "./scan-loop";

// Lector del QR del carnet en modo anfitrión (ADR-035 regla 8): BarcodeDetector nativo si existe,
// jsQR sobre un canvas si no; foto como respaldo. El token solo lo valida el servidor. El sondeo y el
// envío viven en `scan-loop.ts` (ADR-118 regla 19): una lectura a la vez y un rechazo con su mensaje.
// También lo que decide con una foto y con un segundo toque a «Escanear» (ADR-120 regla 15): los dos
// reciben `camera.stop`, porque una foto apaga la cámara antes de responder y un arranque, antes de abrir
// otra. Y la cámara misma (`createCamera`): acá quedan solo los pasos que tocan el DOM.

type Labels = {
  scan: string;
  stop: string;
  upload: string;
  cameraError: string;
  /** El navegador no pudo abrir la foto: un formato que no lee o un archivo dañado. */
  photoError: string;
  /** La acción no respondió: se cayó la red o el servidor falló. */
  scanError: string;
  /** Sin señal o con mala señal (ADR-182): la lectura quedó pendiente en la cola de este teléfono. */
  queued?: string;
  /** Cuántos esperan para subir, con `{n}`. */
  pending?: string;
  /** Botón para reintentar la subida de la cola ahora mismo. */
  retry?: string;
  /** Etiqueta mientras la cola se está subiendo. */
  retrying?: string;
  /** Confirmación cuando suben varias lecturas pendientes, con `{n}`. */
  uploaded?: string;
  /** Título del aviso cuando la casa rechaza lecturas que venían en la cola. */
  rejectedTitle?: string;
  /** Botón para cerrar el aviso de rechazos de la cola. */
  dismissRejected?: string;
  /** Hora en que se escaneó una lectura rechazada de la cola, con `{hora}`. */
  scannedAt?: string;
};

type Props = {
  labels: Labels;
  onScan: (token: string) => Promise<ScanResult>;
  /** Dónde guardar lo escaneado sin señal (ADR-182); sin clave, el lector no guarda nada. */
  offlineKey?: string;
};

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

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement | HTMLCanvasElement): Promise<DetectedBarcode[]>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorLike;
  }
}

function decodeCanvas(canvas: HTMLCanvasElement): string | null {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return null;
  }
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, image.width, image.height)?.data ?? null;
}

export function LectorCarnet({ labels, onScan, offlineKey }: Props) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [camera] = useState(() => createCamera<MediaStream>());
  const [startOnce] = useState(createStartGate);
  const [state, setState] = useState<ScanState>({ kind: "idle" });
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [rejections, setRejections] = useState<RejectedScan[]>([]);

  // Al volver la señal o al reintentar con mala señal, sube lo guardado uno a uno (ADR-182). La acción
  // y los textos van por referencia para que refrescar la pantalla no reinicie la cola.
  const scan = useRef(onScan);
  const labelsRef = useRef(labels);
  const runnerRef = useRef<OfflineQueueRunner | null>(null);
  useEffect(() => {
    scan.current = onScan;
  }, [onScan]);
  useEffect(() => {
    labelsRef.current = labels;
  }, [labels]);
  useEffect(() => {
    if (!offlineKey) {
      runnerRef.current = null;
      return;
    }
    const storage = createLocalQueueStorage(offlineKey);
    const runner = createOfflineQueueRunner({
      storage,
      isOnline: () => navigator.onLine,
      send: (token) => scan.current(token),
      rethrow: unstable_rethrow,
      onPendingChange: setPending,
      onSyncingChange: setSyncing,
      onFlushed: (result) => {
        if (result.rejected.length > 0) {
          setRejections((current) => [...current, ...result.rejected]);
        }
        if (result.uploaded > 0) {
          router.refresh();
          if (result.pending === 0) {
            const uploadedTemplate = labelsRef.current.uploaded;
            setState((current) => {
              if (current.kind !== "queued") return current;
              if (result.uploaded === 1 && result.lastAcceptedMessage) {
                return { kind: "result", ok: true, message: result.lastAcceptedMessage };
              }
              if (uploadedTemplate) {
                return {
                  kind: "result",
                  ok: true,
                  message: uploadedTemplate.replace("{n}", String(result.uploaded)),
                };
              }
              return { kind: "idle" };
            });
          }
        } else if (result.rejected.length > 0 && result.pending === 0) {
          setState((current) => (current.kind === "queued" ? { kind: "idle" } : current));
        }
      },
    });
    runnerRef.current = runner;
    setPending(storage.read().length);
    void runner.flush({ resetBackoff: true });
    const onOnline = () => void runner.flush({ resetBackoff: true });
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void runner.flush({ resetBackoff: true });
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      runner.stop();
      runnerRef.current = null;
    };
  }, [offlineKey, router]);

  // Salir de la pantalla detiene el lector, como «Detener»: apaga la cámara y cancela el arranque que
  // siga esperando el permiso, que es cuando todavía no hay un flujo que apagar (ADR-127 regla 5).
  useEffect(() => camera.stop, [camera]);

  async function handleToken(token: string) {
    camera.stop();
    const storage = offlineKey ? createLocalQueueStorage(offlineKey) : null;
    if (!storage || navigator.onLine) {
      setState({ kind: "busy" });
    }
    const outcome = await submitScan({
      token,
      now: Date.now(),
      isOnline: navigator.onLine,
      storage,
      send: (value) => scan.current(value),
      rethrow: unstable_rethrow,
      messages: {
        scanError: labels.scanError,
        queued: labels.queued,
      },
    });
    setPending(outcome.pending);
    setState(outcome.state);
    if (outcome.shouldRefresh) {
      router.refresh();
    }
    if (outcome.shouldScheduleRetry) {
      runnerRef.current?.scheduleRetry();
    }
    if (outcome.shouldFlush) {
      void runnerRef.current?.flush({ resetBackoff: true });
    }
  }

  function start() {
    const media = navigator.mediaDevices;
    return camera.start({
      open: media?.getUserMedia
        ? () => media.getUserMedia({ video: { facingMode: "environment" }, audio: false })
        : null,
      attach: async (stream) => {
        const element = video.current;
        if (!element) {
          return false;
        }
        element.srcObject = stream;
        await element.play();
        return true;
      },
      poll: () => {
        const detector = window.BarcodeDetector
          ? new window.BarcodeDetector({ formats: ["qr_code"] })
          : null;
        return startScanLoop({
          intervalMs: 200,
          read: async () => {
            const source = video.current;
            const target = canvas.current;
            if (!source || !target || source.readyState < 2) {
              return null;
            }
            if (detector) {
              const codes = await detector.detect(source);
              return codes[0]?.rawValue ?? null;
            }
            target.width = source.videoWidth;
            target.height = source.videoHeight;
            target.getContext("2d")?.drawImage(source, 0, 0);
            return decodeCanvas(target);
          },
          onToken: (token) => void handleToken(token),
        });
      },
      show: setState,
      cameraError: labels.cameraError,
    });
  }

  async function fromFile(file: File) {
    const target = canvas.current;
    if (!target) {
      return;
    }
    const photo = await readPhoto(
      async () => {
        const bitmap = await createImageBitmap(file);
        target.width = bitmap.width;
        target.height = bitmap.height;
        target.getContext("2d")?.drawImage(bitmap, 0, 0);
        return decodeCanvas(target);
      },
      { unreadable: labels.photoError, noCode: labels.cameraError },
      camera.stop,
    );
    if (photo.kind === "token") {
      await handleToken(photo.token);
    } else {
      setState(photo);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {pending > 0 && labels.pending ? (
        <div
          data-cola-pendiente={pending}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-oe-yellow-soft px-4 py-2 font-semibold text-oe-navy"
        >
          <output>{labels.pending.replace("{n}", String(pending))}</output>
          {labels.retry ? (
            <button
              type="button"
              className="boton-secundario min-h-11 px-3 py-1 text-sm"
              disabled={syncing}
              onClick={() => void runnerRef.current?.flush({ resetBackoff: true })}
            >
              {syncing && labels.retrying ? labels.retrying : labels.retry}
            </button>
          ) : null}
        </div>
      ) : null}
      {rejections.length > 0 ? (
        <div
          role="alert"
          data-cola-rechazos={rejections.length}
          className="flex flex-col gap-2 rounded-xl border-2 border-borde bg-fondo px-4 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {labels.rejectedTitle ? (
              <p className="font-semibold text-oe-orange">{labels.rejectedTitle}</p>
            ) : null}
            {labels.dismissRejected ? (
              <button
                type="button"
                className="boton-secundario min-h-11 px-3 py-1 text-sm"
                onClick={() => setRejections([])}
              >
                {labels.dismissRejected}
              </button>
            ) : null}
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {rejections.map((item, index) => {
              const formattedTime = formatQueuedScanTime(item.at);
              const timeLabel =
                formattedTime && labels.scannedAt
                  ? labels.scannedAt.replace("{hora}", formattedTime)
                  : "";
              return (
                <li key={`${item.token}-${item.at}-${index}`} className="flex flex-wrap gap-x-2">
                  {timeLabel ? <span className="text-tinta-suave">{timeLabel}:</span> : null}
                  <span className="font-semibold text-oe-orange">{item.message}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {state.kind === "scanning" ? (
          <button
            type="button"
            className="boton-secundario"
            onClick={() => {
              camera.stop();
              setState({ kind: "idle" });
            }}
          >
            {labels.stop}
          </button>
        ) : (
          <button
            type="button"
            className="boton-calido"
            onClick={() => void startOnce(start, camera.stop)}
            disabled={state.kind === "busy"}
          >
            {labels.scan}
          </button>
        )}
        <label className="boton-secundario cursor-pointer">
          <span>{labels.upload}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void fromFile(file);
              }
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <video
        ref={video}
        playsInline
        muted
        className={`w-full max-w-md rounded-[var(--radius-cartel)] bg-black ${state.kind === "scanning" ? "" : "hidden"}`}
      >
        <track kind="captions" />
      </video>
      <canvas ref={canvas} className="hidden" />
      {state.kind === "queued" ? (
        <output
          data-estado="pendiente"
          className="block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-2 font-semibold text-oe-navy"
        >
          {state.message}
        </output>
      ) : null}
      {state.kind === "result" ? (
        <output className={`block text-lg font-semibold ${state.ok ? "" : "text-oe-orange"}`}>
          {state.message}
        </output>
      ) : null}
      {state.kind === "error" ? (
        <p role="alert" className="text-oe-orange">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
