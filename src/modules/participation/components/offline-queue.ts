import { APP_TIME_ZONE } from "@/shared/lib/dates-pure";
import { type ScanResult, type ScanState, sendScan } from "./scan-loop";

// La cola del registro sin señal (ADR-182): lo que el modo anfitrión escaneó sin red, guardado en el
// teléfono hasta que vuelva la conexión. Lógica pura, para probarla sin navegador.

export const OFFLINE_QUEUE_MAX = 300;
export const OFFLINE_RETRY_DELAYS_MS = [3_000, 6_000, 12_000, 30_000] as const;

export interface QueuedScan {
  token: string;
  /** Cuándo se escaneó en el teléfono: solo para mostrarlo; la casa registra con su propia hora. */
  at: number;
}

export interface RejectedScan {
  token: string;
  at: number;
  message: string;
}

export interface QueueStorage {
  read(): QueuedScan[];
  /** Devuelve false si el navegador no pudo guardar la cola (cuota, modo privado). */
  write(queue: QueuedScan[]): boolean;
}

export interface SubmitScanOptions {
  token: string;
  now: number;
  isOnline: boolean;
  storage: QueueStorage | null;
  send: (token: string) => Promise<ScanResult>;
  rethrow: (error: unknown) => void;
  messages: {
    scanError: string;
    queued?: string | undefined;
  };
}

export interface SubmitScanOutcome {
  state: ScanState;
  pending: number;
  shouldRefresh: boolean;
  shouldScheduleRetry: boolean;
  shouldFlush: boolean;
}

export interface FlushResult {
  uploaded: number;
  lastAcceptedMessage: string | null;
  rejected: RejectedScan[];
  pending: number;
  interrupted: boolean;
}

export interface OfflineQueueRunnerOptions {
  storage: QueueStorage;
  isOnline: () => boolean;
  send: (token: string) => Promise<ScanResult>;
  rethrow: (error: unknown) => void;
  onPendingChange: (pending: number) => void;
  onFlushed: (result: FlushResult) => void;
  onSyncingChange?: (syncing: boolean) => void;
  retryDelaysMs?: readonly number[];
}

export interface OfflineQueueRunner {
  flush(options?: { resetBackoff?: boolean }): Promise<FlushResult | null>;
  scheduleRetry(): void;
  stop(): void;
}

/** Lee la cola guardada; lo que no tenga la forma esperada se descarta. */
export function parseQueue(raw: string | null): QueuedScan[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (item): item is QueuedScan =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as QueuedScan).token === "string" &&
        (item as QueuedScan).token.length > 0 &&
        typeof (item as QueuedScan).at === "number",
    );
  } catch {
    return [];
  }
}

/** Suma un escaneo: el mismo carnet dos veces cuenta una, y la cola no pasa del tope. */
export function enqueueScan(queue: QueuedScan[], token: string, at: number): QueuedScan[] {
  if (queue.some((item) => item.token === token)) return queue;
  return [...queue, { token, at }].slice(-OFFLINE_QUEUE_MAX);
}

/** Quita de la cola lo que ya subió. */
export function dequeue(queue: QueuedScan[], token: string): QueuedScan[] {
  return queue.filter((item) => item.token !== token);
}

/**
 * Envía una lectura del carnet y, cuando el modo anfitrión tiene cola local (ADR-182), guarda lo
 * que no llegó a la casa como pendiente (nunca como registrado) y pide programar su reintento.
 * Si el navegador no pudo persistir la cola, devuelve el error real para no mentirle al anfitrión.
 */
export async function submitScan(options: SubmitScanOptions): Promise<SubmitScanOutcome> {
  const { token, now, isOnline, storage, send, rethrow, messages } = options;
  const enqueuePending = (fallbackMessage: string): SubmitScanOutcome => {
    if (!storage) {
      return {
        state: { kind: "error", message: fallbackMessage },
        pending: 0,
        shouldRefresh: false,
        shouldScheduleRetry: false,
        shouldFlush: false,
      };
    }
    const queue = enqueueScan(storage.read(), token, now);
    if (!storage.write(queue)) {
      return {
        state: { kind: "error", message: fallbackMessage },
        pending: storage.read().length,
        shouldRefresh: false,
        shouldScheduleRetry: false,
        shouldFlush: false,
      };
    }
    return {
      state: { kind: "queued", message: messages.queued ?? fallbackMessage },
      pending: queue.length,
      shouldRefresh: false,
      shouldScheduleRetry: true,
      shouldFlush: false,
    };
  };

  if (storage && !isOnline) {
    return enqueuePending(messages.scanError);
  }
  const next = await sendScan(send, token, messages.scanError, rethrow);
  if (storage && next.kind === "error") {
    return enqueuePending(next.message);
  }
  const pending = storage ? storage.read().length : 0;
  return {
    state: next,
    pending,
    shouldRefresh: next.kind === "result",
    shouldScheduleRetry: false,
    shouldFlush: next.kind === "result" && pending > 0,
  };
}

/** Hora en que se escaneó un carnet en el teléfono, en la zona de la OE, para mostrarla al anfitrión. */
export function formatQueuedScanTime(at: number): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: APP_TIME_ZONE,
    timeStyle: "short",
  }).format(date);
}

/**
 * Sube la cola pendiente uno a uno y programa reintentos con espera creciente cuando hay mala señal
 * aunque el navegador siga reportando conexión (`navigator.onLine === true`). Un solo envío corre a
 * la vez y `stop()` cancela los temporizadores pendientes al desmontar el lector. Lo que el servidor
 * rechaza sale de la cola (ADR-182 regla 2) pero llega en `rejected` con su motivo y su hora.
 */
export function createOfflineQueueRunner(options: OfflineQueueRunnerOptions): OfflineQueueRunner {
  const delays = options.retryDelaysMs?.length ? options.retryDelaysMs : OFFLINE_RETRY_DELAYS_MS;
  let flushing = false;
  let stopped = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleRetry(): void {
    if (stopped || timer !== null || !options.isOnline()) return;
    if (options.storage.read().length === 0) return;
    const delay = delays[Math.min(attempt, delays.length - 1)] ?? OFFLINE_RETRY_DELAYS_MS[0];
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, delay);
  }

  async function flush(flushOptions?: { resetBackoff?: boolean }): Promise<FlushResult | null> {
    if (stopped) return null;
    if (flushOptions?.resetBackoff) {
      clearTimer();
      attempt = 0;
    }
    if (flushing || !options.isOnline()) return null;
    if (options.storage.read().length === 0) {
      clearTimer();
      attempt = 0;
      return null;
    }
    clearTimer();
    flushing = true;
    options.onSyncingChange?.(true);
    let uploaded = 0;
    let lastAcceptedMessage: string | null = null;
    const rejected: RejectedScan[] = [];
    let interrupted = false;
    const attempted = new Set<string>();
    try {
      while (!stopped && options.isOnline()) {
        const nextItem = options.storage.read().find((item) => !attempted.has(item.token));
        if (!nextItem) break;
        attempted.add(nextItem.token);
        let response: ScanResult;
        try {
          response = await options.send(nextItem.token);
        } catch (error) {
          options.rethrow(error);
          interrupted = true;
          break;
        }
        if (!options.storage.write(dequeue(options.storage.read(), nextItem.token))) {
          interrupted = true;
          break;
        }
        if (response.ok) {
          uploaded += 1;
          lastAcceptedMessage = response.message;
        } else {
          rejected.push({ token: nextItem.token, at: nextItem.at, message: response.message });
        }
      }
    } finally {
      flushing = false;
      const pending = options.storage.read().length;
      if (!stopped) {
        options.onSyncingChange?.(false);
        options.onPendingChange(pending);
        options.onFlushed({ uploaded, lastAcceptedMessage, rejected, pending, interrupted });
        const processed = uploaded + rejected.length;
        if (pending === 0) {
          attempt = 0;
          clearTimer();
        } else if (interrupted) {
          attempt = processed > 0 ? 0 : Math.min(attempt + 1, delays.length - 1);
          scheduleRetry();
        } else {
          attempt = 0;
          scheduleRetry();
        }
      }
    }
    return {
      uploaded,
      lastAcceptedMessage,
      rejected,
      pending: options.storage.read().length,
      interrupted,
    };
  }

  function stop(): void {
    stopped = true;
    clearTimer();
  }

  return { flush, scheduleRetry, stop };
}
