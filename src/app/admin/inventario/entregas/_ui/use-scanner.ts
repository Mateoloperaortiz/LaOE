import { useCallback, useEffect, useRef, useState } from "react";
import { type OpenReader, openReader } from "./code-reader";

/** La cámara de la consola: `onRead` recibe cada código y `onFailure` avisa si no se pudo abrir. */
export function useScanner(onRead: (code: string) => void, onFailure: () => void) {
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const reader = useRef<OpenReader | null>(null);
  // La cámara queda abierta entre renders: lee siempre con la última versión de `onRead`.
  const latestOnRead = useRef(onRead);
  latestOnRead.current = onRead;

  const stop = useCallback(() => {
    reader.current?.stop();
    reader.current = null;
    setScanning(false);
  }, []);
  useEffect(() => stop, [stop]);

  async function start() {
    stop();
    if (!video.current) return;
    setScanning(true);
    try {
      reader.current = await openReader(video.current, (code) => latestOnRead.current(code));
    } catch {
      stop();
      onFailure();
    }
  }

  return { video, scanning, start, stop };
}
