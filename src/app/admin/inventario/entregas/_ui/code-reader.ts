// El lector de códigos de la consola (ADR-191). Usa el nativo del navegador cuando existe y entiende
// Code 128; si no, como en Safari de iPhone, la librería ZXing, que se carga solo al abrir la cámara.

type OnRead = (code: string) => void;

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

/** Prepara el lector, que arranca el video, empieza a leer y devuelve cómo detener la lectura. */
async function loadDecoder(): Promise<
  (video: HTMLVideoElement, onRead: OnRead) => Promise<() => void>
> {
  const detector = await nativeDetector();
  if (detector) {
    return async (video, onRead) => {
      await video.play();
      const timer = window.setInterval(async () => {
        if (video.readyState < 2) return;
        try {
          for (const found of await detector.detect(video)) onRead(found.rawValue);
        } catch {
          // Un cuadro que no se pudo leer no detiene el lector.
        }
      }, 250);
      return () => window.clearInterval(timer);
    };
  }
  const { BrowserMultiFormatReader } = await import("@zxing/browser");
  const reader = new BrowserMultiFormatReader(undefined, {
    delayBetweenScanAttempts: 250,
    delayBetweenScanSuccess: 1200,
  });
  return async (video, onRead) => {
    // ZXing arranca el video por su cuenta: si el primer intento falla, espera a que cargue y repite.
    const controls = await reader.decodeFromVideoElement(video, (result) => {
      if (result) onRead(result.getText());
    });
    return controls.stop;
  };
}

/**
 * Abre la cámara trasera en `video` y llama a `onRead` con cada código. `signal` la apaga, también si
 * todavía espera el permiso (como ADR-127 regla 5 en el lector del carnet); si esto falla, quien
 * llama la aborta.
 */
export async function openReader(
  video: HTMLVideoElement,
  onRead: OnRead,
  signal: AbortSignal,
): Promise<void> {
  const decode = await loadDecoder();
  const stream = await navigator.mediaDevices.getUserMedia(REAR_CAMERA);
  const turnOff = () => {
    for (const track of stream.getTracks()) track.stop();
    // Otro arranque pudo poner ya su flujo en el mismo video.
    if (video.srcObject === stream) video.srcObject = null;
  };
  if (signal.aborted) return turnOff();
  signal.addEventListener("abort", turnOff);
  video.srcObject = stream;
  try {
    const stopReading = await decode(video, onRead);
    if (signal.aborted) stopReading();
    else signal.addEventListener("abort", stopReading);
  } catch (error) {
    // Apagarla mientras el video arranca también lo hace fallar, y eso no es un error.
    if (!signal.aborted) throw error;
  }
}
