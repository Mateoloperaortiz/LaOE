import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createOfflineQueueRunner,
  dequeue,
  enqueueScan,
  type FlushResult,
  formatQueuedScanTime,
  OFFLINE_QUEUE_MAX,
  parseQueue,
  type QueuedScan,
  type QueueStorage,
  submitScan,
} from "@/modules/participation/components/offline-queue";
import { sseComment, sseEvent, sseStream } from "@/shared/lib/sse";

// La ola 4: el flujo SSE (ADR-179) y la cola del registro sin señal (ADR-182).

async function drain(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value);
  }
}

describe("el flujo SSE", () => {
  it("un evento lleva su dato en JSON y el latido es un comentario", () => {
    expect(sseEvent({ n: 1 })).toBe('data: {"n":1}\n\n');
    expect(sseEvent({ n: 1 }, 3000)).toBe('retry: 3000\ndata: {"n":1}\n\n');
    expect(sseComment()).toBe(": latido\n\n");
  });

  it("manda solo lo que cambió, late mientras no cambia y se cierra al tope", async () => {
    let clock = 0;
    const states = [{ n: 1 }, { n: 1 }, { n: 1 }, { n: 2 }, { n: 2 }];
    let index = 0;
    const text = await drain(
      sseStream(
        new AbortController().signal,
        async () => states[Math.min(index++, states.length - 1)],
        {
          intervalMs: 10,
          heartbeatMs: 20,
          maxMs: 50,
          now: () => clock,
          sleep: async (ms) => {
            clock += ms;
          },
        },
      ),
    );
    expect(text.match(/^data: /gm)).toHaveLength(2);
    expect(text).toContain('data: {"n":1}');
    expect(text).toContain('data: {"n":2}');
    expect(text).toContain(": latido");
  });

  it("si la lectura falla, el flujo se cierra sin romper", async () => {
    const text = await drain(
      sseStream(new AbortController().signal, async () => {
        throw new Error("sin permiso");
      }),
    );
    expect(text).toBe("");
  });

  it("un pedido que se corta cierra el flujo", async () => {
    const controller = new AbortController();
    controller.abort();
    expect(await drain(sseStream(controller.signal, async () => ({ n: 1 })))).toBe("");
  });
});

function memoryStorage(initial: QueuedScan[] = [], writable = true): QueueStorage {
  let current = [...initial];
  return {
    read: () => [...current],
    write: (next) => {
      if (!writable) return false;
      current = [...next];
      return true;
    },
  };
}

describe("la cola sin señal", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("el mismo carnet dos veces cuenta una y se quita al subir", () => {
    let queue = enqueueScan([], "oe1-a", 1);
    queue = enqueueScan(queue, "oe1-a", 2);
    queue = enqueueScan(queue, "oe1-b", 3);
    expect(queue.map((item) => item.token)).toEqual(["oe1-a", "oe1-b"]);
    expect(dequeue(queue, "oe1-a").map((item) => item.token)).toEqual(["oe1-b"]);
  });

  it("no pasa del tope y descarta lo que no tiene la forma esperada", () => {
    let queue = parseQueue(null);
    for (let index = 0; index < OFFLINE_QUEUE_MAX + 5; index += 1) {
      queue = enqueueScan(queue, `oe1-${index}`, index);
    }
    expect(queue).toHaveLength(OFFLINE_QUEUE_MAX);
    expect(parseQueue('[{"token":"oe1-x","at":1},{"token":""},"otra"]')).toEqual([
      { token: "oe1-x", at: 1 },
    ]);
    expect(parseQueue("{roto")).toEqual([]);
  });

  it("con mala señal la lectura queda pendiente en la cola, no como guardada, y pide reintentar", async () => {
    const storage = memoryStorage();
    const outcome = await submitScan({
      token: "oe1-mala-senal",
      now: 1_000,
      isOnline: true,
      storage,
      send: async () => {
        throw new TypeError("Failed to fetch");
      },
      rethrow: () => {},
      messages: {
        scanError: "No llegó.",
        queued: "Pendiente de subir.",
      },
    });

    expect(outcome.state).toEqual({ kind: "queued", message: "Pendiente de subir." });
    expect(outcome.pending).toBe(1);
    expect(outcome.shouldRefresh).toBe(false);
    expect(outcome.shouldScheduleRetry).toBe(true);
    expect(storage.read()).toEqual([{ token: "oe1-mala-senal", at: 1_000 }]);
  });

  it("sin señal también queda pendiente y si el navegador no guarda la cola muestra el error", async () => {
    const okStorage = memoryStorage();
    const queued = await submitScan({
      token: "oe1-sin-red",
      now: 2_000,
      isOnline: false,
      storage: okStorage,
      send: async () => ({ ok: true, message: "No debería correr" }),
      rethrow: () => {},
      messages: { scanError: "No llegó.", queued: "Pendiente de subir." },
    });
    expect(queued.state).toEqual({ kind: "queued", message: "Pendiente de subir." });
    expect(queued.pending).toBe(1);
    expect(queued.shouldScheduleRetry).toBe(true);

    const brokenStorage = memoryStorage([], false);
    const failed = await submitScan({
      token: "oe1-sin-espacio",
      now: 3_000,
      isOnline: true,
      storage: brokenStorage,
      send: async () => {
        throw new TypeError("Failed to fetch");
      },
      rethrow: () => {},
      messages: { scanError: "No llegó.", queued: "Pendiente de subir." },
    });
    expect(failed.state).toEqual({ kind: "error", message: "No llegó." });
    expect(failed.pending).toBe(0);
    expect(failed.shouldScheduleRetry).toBe(false);
  });

  it("cuando una lectura posterior llega al servidor con la cola pendiente, dispara la subida", async () => {
    const storage = memoryStorage([{ token: "oe1-pendiente", at: 1_000 }]);
    const outcome = await submitScan({
      token: "oe1-en-vivo",
      now: 2_000,
      isOnline: true,
      storage,
      send: async () => ({ ok: true, message: "Ana quedó registrada." }),
      rethrow: () => {},
      messages: { scanError: "No llegó.", queued: "Pendiente de subir." },
    });

    expect(outcome.state).toEqual({ kind: "result", ok: true, message: "Ana quedó registrada." });
    expect(outcome.shouldRefresh).toBe(true);
    expect(outcome.shouldFlush).toBe(true);
  });

  it("la cola se reintenta sola con mala señal aunque el navegador siga marcando conexión", async () => {
    vi.useFakeTimers();
    const storage = memoryStorage([{ token: "oe1-mala-senal", at: 1_000 }]);
    const send = vi
      .fn<(token: string) => Promise<{ ok: boolean; message: string }>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ ok: true, message: "Ana quedó registrada." });
    const pendingSeen: number[] = [];
    const flushed: { uploaded: number; lastAcceptedMessage: string | null; pending: number }[] = [];
    const runner = createOfflineQueueRunner({
      storage,
      isOnline: () => true,
      send,
      rethrow: () => {},
      onPendingChange: (n) => void pendingSeen.push(n),
      onFlushed: (result) =>
        void flushed.push({
          uploaded: result.uploaded,
          lastAcceptedMessage: result.lastAcceptedMessage,
          pending: result.pending,
        }),
      retryDelaysMs: [3_000, 6_000],
    });

    // Entra a la cola mientras navigator.onLine sigue en true: programa el reintento.
    runner.scheduleRetry();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(storage.read()).toHaveLength(1);

    // El primer reintento falló: programa el siguiente y al volver la señal sube y vacía la cola.
    await vi.advanceTimersByTimeAsync(6_000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(storage.read()).toEqual([]);
    expect(flushed.at(-1)).toEqual({
      uploaded: 1,
      lastAcceptedMessage: "Ana quedó registrada.",
      pending: 0,
    });
    expect(pendingSeen.at(-1)).toBe(0);
    runner.stop();
  });

  it("detener el corredor cancela el reintento pendiente y una señal del framework no borra la cola", async () => {
    vi.useFakeTimers();
    const storage = memoryStorage([{ token: "oe1-espera", at: 1_000 }]);
    const send = vi.fn(async () => ({ ok: true, message: "OK" }));
    const runner = createOfflineQueueRunner({
      storage,
      isOnline: () => true,
      send,
      rethrow: () => {},
      onPendingChange: () => {},
      onFlushed: () => {},
      retryDelaysMs: [3_000],
    });
    runner.scheduleRetry();
    runner.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send).not.toHaveBeenCalled();

    const redirect = new Error("NEXT_REDIRECT");
    const authStorage = memoryStorage([{ token: "oe1-sin-sesion", at: 2_000 }]);
    const authRunner = createOfflineQueueRunner({
      storage: authStorage,
      isOnline: () => true,
      send: async () => {
        throw redirect;
      },
      rethrow: (error) => {
        if (error === redirect) throw error;
      },
      onPendingChange: () => {},
      onFlushed: () => {},
    });
    await expect(authRunner.flush()).rejects.toBe(redirect);
    expect(authStorage.read()).toEqual([{ token: "oe1-sin-sesion", at: 2_000 }]);
    authRunner.stop();
  });

  it("los rechazos del servidor al subir la cola salen de la cola y llegan con su motivo y su hora", async () => {
    const storage = memoryStorage([
      { token: "oe1-valido", at: 1_000 },
      { token: "oe1-vencido", at: 2_000 },
      { token: "oe1-cerrada", at: 3_000 },
    ]);
    const send = vi
      .fn<(token: string) => Promise<{ ok: boolean; message: string }>>()
      .mockResolvedValueOnce({ ok: true, message: "Ana quedó registrada." })
      .mockResolvedValueOnce({ ok: false, message: "Ese carnet venció." })
      .mockResolvedValueOnce({ ok: false, message: "La ocasión ya cerró." });
    const flushed: FlushResult[] = [];
    const runner = createOfflineQueueRunner({
      storage,
      isOnline: () => true,
      send,
      rethrow: () => {},
      onPendingChange: () => {},
      onFlushed: (result) => void flushed.push(result),
    });

    const result = await runner.flush();
    expect(storage.read()).toEqual([]);
    expect(result).toEqual({
      uploaded: 1,
      lastAcceptedMessage: "Ana quedó registrada.",
      rejected: [
        { token: "oe1-vencido", at: 2_000, message: "Ese carnet venció." },
        { token: "oe1-cerrada", at: 3_000, message: "La ocasión ya cerró." },
      ],
      pending: 0,
      interrupted: false,
    });
    expect(flushed).toEqual([result]);
    expect(formatQueuedScanTime(Date.UTC(2026, 10, 20, 19, 5))).toMatch(/2:05/);
    expect(formatQueuedScanTime(Number.NaN)).toBe("");
    runner.stop();
  });

  it("si un rechazo ocurre antes de un corte de red, el rechazo se avisa y lo demás sigue en la cola", async () => {
    vi.useFakeTimers();
    const storage = memoryStorage([
      { token: "oe1-revocado", at: 1_000 },
      { token: "oe1-pendiente", at: 2_000 },
    ]);
    const send = vi
      .fn<(token: string) => Promise<{ ok: boolean; message: string }>>()
      .mockResolvedValueOnce({ ok: false, message: "Ese carnet ya no vale." })
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ ok: true, message: "Luis quedó registrado." });
    const flushed: FlushResult[] = [];
    const runner = createOfflineQueueRunner({
      storage,
      isOnline: () => true,
      send,
      rethrow: () => {},
      onPendingChange: () => {},
      onFlushed: (result) => void flushed.push(result),
      retryDelaysMs: [3_000, 6_000],
    });

    await runner.flush();
    expect(storage.read()).toEqual([{ token: "oe1-pendiente", at: 2_000 }]);
    expect(flushed[0]).toEqual({
      uploaded: 0,
      lastAcceptedMessage: null,
      rejected: [{ token: "oe1-revocado", at: 1_000, message: "Ese carnet ya no vale." }],
      pending: 1,
      interrupted: true,
    });

    // Como avanzó la cola (sacó el rechazado), el reintento vuelve a arrancar en 3 s y sube el restante.
    await vi.advanceTimersByTimeAsync(3_000);
    expect(storage.read()).toEqual([]);
    expect(flushed[1]).toEqual({
      uploaded: 1,
      lastAcceptedMessage: "Luis quedó registrado.",
      rejected: [],
      pending: 0,
      interrupted: false,
    });
    runner.stop();
  });
});
