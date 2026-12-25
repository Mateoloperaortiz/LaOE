// El lector de códigos de la consola (ADR-191). Usa el nativo del navegador cuando existe y entiende
// Code 128; si no, como en Safari de iPhone, la librería ZXing, que se carga solo al abrir la cámara.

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
const REAR_CAMERA = { video: { facingMode: "environment" }, audio: false };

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
    const stream = await navigator.mediaDevices.getUserMedia(REAR_CAMERA);
    video.srcObject = stream;
    await video.play();
    const timer = window.setInterval(async () => {
      if (video.readyState < 2) return;
      try {
        for (const found of await detector.detect(video)) onRead(found.rawValue);
      } catch {
        // Un cuadro que no se pudo leer no detiene el lector.
      }
    }, 250);
    return {
      stop: () => {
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
  const controls = await reader.decodeFromConstraints(REAR_CAMERA, video, (result) => {
    if (result) onRead(result.getText());
  });
  return {
    stop: () => {
      controls.stop();
      const stream = video.srcObject;
      if (stream instanceof MediaStream) for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
    },
  };
}
