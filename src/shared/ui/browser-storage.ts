// Lo que recuerda este navegador (`localStorage`). El almacenamiento puede estar bloqueado o lleno: la
// pantalla sigue igual y solo no se acuerda.

/** Lo guardado en `key`: `null` si no hay nada y `undefined` si no se puede leer el almacenamiento. */
export function readStored(key: string): string | null | undefined {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

/** Guarda `value`, o borra la clave con `null`. Responde si se pudo. */
export function writeStored(key: string, value: string | null): boolean {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
