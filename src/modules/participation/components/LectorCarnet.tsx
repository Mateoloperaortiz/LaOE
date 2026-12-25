"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { formatQueuedScanTime, type RejectedScan } from "./offline-queue";
import {
  createCamera,
  createStartGate,
  readPhoto,
  type ScanResult,
  type ScanState,
  startScanLoop,
} from "./scan-loop";
import { useScanSubmission } from "./use-scan-submission";

// Lector del QR del carnet en modo anfitrión (ADR-035): BarcodeDetector nativo si existe, jsQR
// sobre un canvas si no; foto como respaldo. El token solo lo valida el servidor. Acá quedan los
// pasos que tocan el DOM; lo que se decide vive en `scan-loop.ts` y el envío, en su hook.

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
  /** Dónde guardar lo escaneado sin señal; sin clave, el lector no guarda nada. */
  offlineKey?: string;
};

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

/** Dibuja la imagen en el lienzo y busca el QR con jsQR. */
function decodeImage(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource,
  width: number,
  height: number,
): string | null {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  return jsQR(data, width, height)?.data ?? null;
}

type QueueBannerProps = { labels: Labels; pending: number; syncing: boolean; onRetry: () => void };

function QueueBanner({ labels, pending, syncing, onRetry }: QueueBannerProps) {
  if (pending === 0 || !labels.pending) return null;
  return (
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
          onClick={onRetry}
        >
          {syncing && labels.retrying ? labels.retrying : labels.retry}
        </button>
      ) : null}
    </div>
  );
}

type RejectionsProps = { labels: Labels; rejections: RejectedScan[]; onDismiss: () => void };

function Rejections({ labels, rejections, onDismiss }: RejectionsProps) {
  if (rejections.length === 0) return null;
  return (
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
            onClick={onDismiss}
          >
            {labels.dismissRejected}
          </button>
        ) : null}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {rejections.map((item, index) => {
          const time = formatQueuedScanTime(item.at);
          return (
            <li key={`${item.token}-${item.at}-${index}`} className="flex flex-wrap gap-x-2">
              {time && labels.scannedAt ? (
                <span className="text-tinta-suave">
                  {labels.scannedAt.replace("{hora}", time)}:
                </span>
              ) : null}
              <span className="font-semibold text-oe-orange">{item.message}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Outcome({ state }: { state: ScanState }) {
  switch (state.kind) {
    case "queued":
      return (
        <output
          data-estado="pendiente"
          className="block rounded-xl border border-borde bg-oe-yellow-soft px-4 py-2 font-semibold text-oe-navy"
        >
          {state.message}
        </output>
      );
    case "result":
      return (
        <output className={`block text-lg font-semibold ${state.ok ? "" : "text-oe-orange"}`}>
          {state.message}
        </output>
      );
    case "error":
      return (
        <p role="alert" className="text-oe-orange">
          {state.message}
        </p>
      );
    default:
      return null;
  }
}

/** La cámara, la foto y el envío de lo leído. */
function useQrReader({ labels, onScan, offlineKey }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [camera] = useState(() => createCamera<MediaStream>());
  const [startOnce] = useState(createStartGate);
  const queue = useScanSubmission({ onScan, offlineKey, messages: labels });
  const { setState } = queue;

  // Salir de la pantalla detiene el lector, como «Detener» (ADR-127).
  useEffect(() => camera.stop, [camera]);

  async function handleToken(token: string) {
    camera.stop();
    await queue.submit(token);
  }

  async function attach(stream: MediaStream) {
    const element = video.current;
    if (!element) return false;
    element.srcObject = stream;
    await element.play();
    return true;
  }

  function poll() {
    const detector = window.BarcodeDetector
      ? new window.BarcodeDetector({ formats: ["qr_code"] })
      : null;
    return startScanLoop({
      intervalMs: 200,
      read: async () => {
        const source = video.current;
        const target = canvas.current;
        if (!source || !target || source.readyState < 2) return null;
        if (detector) return (await detector.detect(source))[0]?.rawValue ?? null;
        return decodeImage(target, source, source.videoWidth, source.videoHeight);
      },
      onToken: (token) => void handleToken(token),
    });
  }

  function start() {
    const media = navigator.mediaDevices;
    return camera.start({
      // Fuera de un contexto seguro `mediaDevices` no existe, aunque el tipo diga que sí.
      open: media?.getUserMedia
        ? () => media.getUserMedia({ video: { facingMode: "environment" }, audio: false })
        : null,
      attach,
      poll,
      show: setState,
      cameraError: labels.cameraError,
    });
  }

  async function handlePhoto(file: File) {
    const target = canvas.current;
    if (!target) return;
    const photo = await readPhoto(
      async () => {
        const bitmap = await createImageBitmap(file);
        return decodeImage(target, bitmap, bitmap.width, bitmap.height);
      },
      { unreadable: labels.photoError, noCode: labels.cameraError },
      camera.stop,
    );
    if (photo.kind === "token") await handleToken(photo.token);
    else setState(photo);
  }

  return {
    queue,
    video,
    canvas,
    fromFile: handlePhoto,
    start: () => void startOnce(start, camera.stop),
    stop() {
      camera.stop();
      setState({ kind: "idle" });
    },
  };
}

export function QrReader(props: Props) {
  const { labels } = props;
  const { queue, video, canvas, fromFile, start, stop } = useQrReader(props);
  const { state } = queue;
  return (
    <div className="flex flex-col gap-4">
      <QueueBanner
        labels={labels}
        pending={queue.pending}
        syncing={queue.syncing}
        onRetry={queue.retry}
      />
      <Rejections
        labels={labels}
        rejections={queue.rejections}
        onDismiss={queue.dismissRejections}
      />
      <div className="flex flex-wrap gap-3">
        {state.kind === "scanning" ? (
          <button type="button" className="boton-secundario" onClick={stop}>
            {labels.stop}
          </button>
        ) : (
          <button
            type="button"
            className="boton-calido"
            onClick={start}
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
      <Outcome state={state} />
    </div>
  );
}
