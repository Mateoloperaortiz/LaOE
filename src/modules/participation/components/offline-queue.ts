import { APP_TIME_ZONE } from "@/shared/lib/dates-pure";
import { type ScanResult, type ScanState, sendScan } from "./scan-loop";

// La cola del registro sin señal (ADR-182): lo que el modo anfitrión escaneó sin red, guardado en el
// teléfono hasta que vuelva la conexión. Lógica pura, para probarla sin navegador.

export const OFFLINE_QUEUE_MAX = 300;
const OFFLINE_RETRY_DELAYS_MS = [3_000, 6_000, 12_000, 30_000] as const;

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

interface SubmitScanOptions {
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

interface SubmitScanOutcome {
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

interface OfflineQueueRunnerOptions {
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

const QUIET = { shouldRefresh: false, shouldScheduleRetry: false, shouldFlush: false };

/**
 * Envía una lectura del carnet. Con cola local, lo que no llegó a la casa queda pendiente (nunca
 * como registrado) y pide su reintento; si el navegador no pudo guardarlo, responde el error real.
 */
export async function submitScan(options: SubmitScanOptions): Promise<SubmitScanOutcome> {
  const { token, now, isOnline, storage, send, rethrow, messages } = options;

  function keep(queueStorage: QueueStorage, message: string): SubmitScanOutcome {
    const queue = enqueueScan(queueStorage.read(), token, now);
    if (!queueStorage.write(queue)) {
      const pending = queueStorage.read().length;
      return { ...QUIET, state: { kind: "error", message }, pending };
    }
    return {
      ...QUIET,
      state: { kind: "queued", message: messages.queued ?? message },
      pending: queue.length,
      shouldScheduleRetry: true,
    };
  }

  if (storage && !isOnline) return keep(storage, messages.scanError);
  const state = await sendScan(send, token, messages.scanError, rethrow);
  if (storage && state.kind === "error") return keep(storage, state.message);
  const pending = storage ? storage.read().length : 0;
  const answered = state.kind === "result";
  return {
    ...QUIET,
    state,
    pending,
    shouldRefresh: answered,
    shouldFlush: answered && pending > 0,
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
 * Sube la cola de a uno y reintenta con espera creciente cuando hay mala señal aunque
 * `navigator.onLine` siga en `true`. Lo que el servidor rechaza sale de la cola pero llega en
 * `rejected` con su motivo y su hora. `stop()` es para siempre.
 */
export function createOfflineQueueRunner(options: OfflineQueueRunnerOptions): OfflineQueueRunner {
  const delays = options.retryDelaysMs?.length ? options.retryDelaysMs : OFFLINE_RETRY_DELAYS_MS;
  let flushing = false;
  let stopped = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const pendingCount = () => options.storage.read().length;

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleRetry(): void {
    if (stopped || timer !== null || !options.isOnline()) return;
    if (pendingCount() === 0) return;
    const delay = delays[Math.min(attempt, delays.length - 1)] ?? OFFLINE_RETRY_DELAYS_MS[0];
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, delay);
  }

  /** Anota en `result` a medida que avanza: `rethrow` puede cortar la subida a la mitad. */
  async function drain(result: Omit<FlushResult, "pending">): Promise<void> {
    const attempted = new Set<string>();
    while (!stopped && options.isOnline()) {
      const next = options.storage.read().find((item) => !attempted.has(item.token));
      if (!next) return;
      attempted.add(next.token);
      let response: ScanResult;
      try {
        response = await options.send(next.token);
      } catch (error) {
        options.rethrow(error);
        result.interrupted = true;
        return;
      }
      if (!options.storage.write(dequeue(options.storage.read(), next.token))) {
        result.interrupted = true;
        return;
      }
      if (response.ok) {
        result.uploaded += 1;
        result.lastAcceptedMessage = response.message;
      } else {
        result.rejected.push({ ...next, message: response.message });
      }
    }
  }

  function settle(result: FlushResult): void {
    options.onSyncingChange?.(false);
    options.onPendingChange(result.pending);
    options.onFlushed(result);
    if (result.pending === 0) {
      attempt = 0;
      clearTimer();
      return;
    }
    const stuck = result.interrupted && result.uploaded + result.rejected.length === 0;
    attempt = stuck ? Math.min(attempt + 1, delays.length - 1) : 0;
    scheduleRetry();
  }

  async function flush(flushOptions?: { resetBackoff?: boolean }): Promise<FlushResult | null> {
    if (stopped) return null;
    if (flushOptions?.resetBackoff) {
      clearTimer();
      attempt = 0;
    }
    if (flushing || !options.isOnline()) return null;
    clearTimer();
    if (pendingCount() === 0) {
      attempt = 0;
      return null;
    }
    flushing = true;
    options.onSyncingChange?.(true);
    const result: Omit<FlushResult, "pending"> = {
      uploaded: 0,
      lastAcceptedMessage: null,
      rejected: [],
      interrupted: false,
    };
    try {
      await drain(result);
    } finally {
      flushing = false;
      if (!stopped) settle({ ...result, pending: pendingCount() });
    }
    return { ...result, pending: pendingCount() };
  }

  function stop(): void {
    stopped = true;
    clearTimer();
  }

  return { flush, scheduleRetry, stop };
}
