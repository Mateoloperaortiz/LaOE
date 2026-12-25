import { useCallback, useEffect, useRef, useState } from "react";
import { openReader } from "./code-reader";

/** La cámara de la consola: `onRead` recibe cada código y `onFailure` avisa si no se pudo abrir. */
export function useScanner(onRead: (code: string) => void, onFailure: () => void) {
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<AbortController | null>(null);
  // La cámara queda abierta entre renders: lee siempre con la última versión de `onRead`.
  const latestOnRead = useRef(onRead);
  useEffect(() => {
    latestOnRead.current = onRead;
  });

  const stop = useCallback(() => {
    camera.current?.abort();
    camera.current = null;
    setScanning(false);
  }, []);
  useEffect(() => stop, [stop]);

  async function start() {
    stop();
    if (!video.current) return;
    const opening = new AbortController();
    camera.current = opening;
    setScanning(true);
    try {
      await openReader(video.current, (code) => latestOnRead.current(code), opening.signal);
    } catch {
      // El fallo de un arranque ya detenido avisa igual, pero no apaga el que lo siguió.
      if (camera.current === opening) stop();
      onFailure();
    }
  }

  return { video, scanning, start, stop };
}
