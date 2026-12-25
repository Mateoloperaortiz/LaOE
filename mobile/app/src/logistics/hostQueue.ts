export type Entry = { token: string; at: number };
export type ScanResult = { ok: boolean; message: string };
export type QueueStore = {
  read: () => Promise<Entry[]>;
  write: (entries: Entry[]) => Promise<void>;
};
export const MAX_PENDING = 300;
export const RETRY_DELAYS = [3000, 6000, 12000, 30000];
export function looksLikeCarnet(value: string) {
  return (
    /^oe1\.[a-z0-9]{10,40}\.\d{1,12}\.[A-Za-z0-9_-]{43}$/.test(value) ||
    /^oe2\.[A-Za-z0-9_-]{32,64}$/.test(value)
  );
}
// Every mutation reads the last committed list. Independent components can reopen an occasion while
// an earlier write finishes, so the lock is scoped to the durable account/occasion namespace.
const locks = new Map<string, Promise<unknown>>();
export function changeQueue<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const pending = locks.get(id);
  const next = (pending ?? Promise.resolve()).catch(() => undefined).then(operation);
  locks.set(id, next);
  const release = () => {
    if (locks.get(id) === next) locks.delete(id);
  };
  void next.then(release, release);
  return next;
}
export function enqueue(id: string, store: QueueStore, token: string, at: number) {
  return changeQueue(id, async () => {
    const list = await store.read();
    if (list.some((e) => e.token === token))
      return { count: list.length, full: false, existing: true };
    if (list.length >= MAX_PENDING) return { count: list.length, full: true };
    await store.write([...list, { token, at }]);
    return { count: list.length + 1, full: false };
  });
}
/** La lectura debe sobrevivir a salir del lector incluso si se pierde la primera respuesta. */
export async function submitHostScan(
  id: string,
  store: QueueStore,
  token: string,
  at: number,
  signal: AbortSignal,
  send: (queued: boolean) => Promise<ScanResult>,
) {
  const staged = await enqueue(id, store, token, at);
  if (staged.full) return { kind: "full" as const, count: staged.count };
  return changeQueue(id, async () => {
    const list = await store.read();
    if (!list.some((e) => e.token === token))
      return { kind: "flushed" as const, count: list.length };
    if (signal.aborted) return { kind: "queued" as const, count: list.length };
    let result: ScanResult;
    try {
      result = await send(!!staged.existing);
    } catch (error) {
      return { kind: "queued" as const, count: list.length, error };
    }
    const rest = list.filter((e) => e.token !== token);
    await store.write(rest);
    return { kind: "result" as const, count: rest.length, result };
  });
}
export async function flushQueue(
  id: string,
  store: QueueStore,
  send: (token: string) => Promise<ScanResult>,
  signal: AbortSignal,
  notify: (result: ScanResult, at: number) => void,
) {
  let count = 0;
  while (!signal.aborted) {
    // Serialize including the request to avoid two copies of a mounted screen sending the same head.
    const didSend = await changeQueue(id, async () => {
      const list = await store.read();
      const entry = list[0];
      if (signal.aborted || !entry) return false;
      const result = await send(entry.token);
      // Once a server result exists, commit it even when navigation interrupted the component.
      await store.write(list.slice(1));
      if (!signal.aborted) notify(result, entry.at);
      return true;
    });
    if (!didSend) break;
    count++;
  }
  return count;
}
