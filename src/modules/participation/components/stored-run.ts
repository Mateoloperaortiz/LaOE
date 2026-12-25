// La partida abierta que guarda este navegador. Con el almacenamiento bloqueado se juega igual: solo
// no se retoma, así que ningún fallo de acá sale a la pantalla.

type StoredRun = { runId: string } & Record<string, unknown>;

export function readStoredRun(key: string, runId: string): StoredRun | null {
  try {
    const raw = window.localStorage.getItem(key);
    const saved = raw ? (JSON.parse(raw) as StoredRun | null) : null;
    return saved?.runId === runId ? saved : null;
  } catch {
    return null;
  }
}

export function writeStoredRun(key: string, run: StoredRun): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(run));
  } catch {}
}

export function clearStoredRun(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {}
}
