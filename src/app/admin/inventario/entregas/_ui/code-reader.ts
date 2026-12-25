// Un solo lector para la casa (ADR-191): el QR del carnet y el Code 128 de las etiquetas. Usa el
// lector nativo del navegador cuando existe y entiende el formato; si no, como en Safari de iPhone,
// la librería ZXing, que se carga solo cuando se abre la cámara.

type OnRead = (code: string) => void;

export interface OpenReader {
  stop: () => void;
}

interface NativeDetector {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}

interface NativeDetectorClass {
  new (options?: { formats: string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const FORMATS = ["code_128", "qr_code"];

async function nativeDetector(): Promise<NativeDetector | null> {
  const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (!Native) return null;
  try {
    const supported = (await Native.getSupportedFormats?.()) ?? [];
    const formats = FORMATS.filter((format) => supported.includes(format));
    return formats.includes("code_128") ? new Native({ formats }) : null;
  } catch {
    return null;
  }
}

/** Abre la cámara trasera en `video` y llama a `onRead` con cada código, hasta que se detenga. */
export async function openReader(video: HTMLVideoElement, onRead: OnRead): Promise<OpenReader> {
  const detector = await nativeDetector();
  if (detector) {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    let active = true;
    const timer = window.setInterval(async () => {
      if (!active || video.readyState < 2) return;
      try {
        for (const found of await detector.detect(video)) onRead(found.rawValue);
      } catch {
        // Un cuadro que no se pudo leer no detiene el lector.
      }
    }, 250);
    return {
      stop: () => {
        active = false;
        window.clearInterval(timer);
        for (const track of stream.getTracks()) track.stop();
        video.srcObject = null;
      },
    };
  }
  const { BrowserMultiFormatReader } = await import("@zxing/browser");
  const reader = new BrowserMultiFormatReader(undefined, {
    delayBetweenScanAttempts: 250,
    delayBetweenScanSuccess: 1200,
  });
  const controls = await reader.decodeFromConstraints(
    { video: { facingMode: "environment" }, audio: false },
    video,
    (result) => {
      if (result) onRead(result.getText());
    },
  );
  return {
    stop: () => {
      controls.stop();
      const stream = video.srcObject;
      if (stream instanceof MediaStream) for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    },
  };
}
