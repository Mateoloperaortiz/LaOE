import { readStored, writeStored } from "@/shared/ui/browser-storage";

// La partida abierta que guarda este navegador.

type StoredRun = { runId: string } & Record<string, unknown>;

export function readStoredRun(key: string, runId: string): StoredRun | null {
  try {
    const saved = JSON.parse(readStored(key) ?? "null") as StoredRun | null;
    return saved?.runId === runId ? saved : null;
  } catch {
    return null;
  }
}

export function writeStoredRun(key: string, run: StoredRun): void {
  writeStored(key, JSON.stringify(run));
}

export function clearStoredRun(key: string): void {
  writeStored(key, null);
}
