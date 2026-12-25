// Lo que el lector del carnet hace sin tocar el DOM (ADR-035): el sondeo, el envío de una lectura,
// la lectura de una foto y el arranque de la cámara.

export type ScanResult = { ok: boolean; message: string };

export type ScanState =
  | { kind: "idle" }
  | { kind: "scanning" }
  | { kind: "busy" }
  | { kind: "queued"; message: string }
  | { kind: "result"; ok: boolean; message: string }
  | { kind: "error"; message: string };

type ScanLoopOptions = {
  /** Lee un cuadro: el token del QR, o `null` si no hay ninguno. */
  read: () => Promise<string | null> | string | null;
  onToken: (token: string) => void;
  intervalMs: number;
};

/**
 * Sondeo del lector (ADR-118). Un tick no arranca mientras el anterior sigue leyendo. Al primer token
 * se detiene solo y lo entrega una vez. Un cuadro que falla cuenta como cuadro sin código.
 */
export function startScanLoop({ read, onToken, intervalMs }: ScanLoopOptions): () => void {
  let stopped = false;
  let reading = false;
  const timer = setInterval(async () => {
    if (reading) {
      return;
    }
    reading = true;
    let token: string | null = null;
    try {
      token = await read();
    } catch {
      token = null;
    } finally {
      reading = false;
    }
    if (!token || stopped) {
      return;
    }
    stop();
    onToken(token);
  }, intervalMs);
  function stop() {
    stopped = true;
    clearInterval(timer);
  }
  return stop;
}

/**
 * Manda una lectura. Un fallo de la red o del servidor responde un error que se puede pintar;
 * `rethrow` deja pasar las señales del framework, como la redirección de una sesión vencida.
 */
export async function sendScan(
  onScan: (token: string) => Promise<ScanResult>,
  token: string,
  failedMessage: string,
  rethrow: (error: unknown) => void,
): Promise<ScanState> {
  try {
    const result = await onScan(token);
    return { kind: "result", ok: result.ok, message: result.message };
  } catch (error) {
    rethrow(error);
    return { kind: "error", message: failedMessage };
  }
}

type PhotoScan = { kind: "token"; token: string } | { kind: "error"; message: string };

/**
 * Lee el carnet de una foto (ADR-120). `decode` rechaza si el navegador no puede abrirla (un HEIC en
 * Chrome, un archivo dañado). Apaga la cámara antes de responder: un error pinta «Escanear» en vez de
 * «Detener», y con la cámara encendida debajo nadie podría detenerla.
 */
export async function readPhoto(
  decode: () => Promise<string | null>,
  messages: { unreadable: string; noCode: string },
  stopCamera: () => void,
): Promise<PhotoScan> {
  let photo: PhotoScan;
  try {
    const token = await decode();
    photo = token ? { kind: "token", token } : { kind: "error", message: messages.noCode };
  } catch {
    photo = { kind: "error", message: messages.unreadable };
  }
  stopCamera();
  return photo;
}

/**
 * Un arranque de la cámara a la vez: mientras el navegador pide el permiso, otro toque responde
 * `false`. El que pasa apaga primero lo que hubiera encendido, porque la guardia se abre un instante
 * antes de que el botón cambie a «Detener».
 */
export function createStartGate(): (
  task: () => Promise<void>,
  stopCamera: () => void,
) => Promise<boolean> {
  let starting = false;
  return async (task, stopCamera) => {
    if (starting) {
      return false;
    }
    starting = true;
    try {
      stopCamera();
      await task();
      return true;
    } finally {
      starting = false;
    }
  };
}

/** Lo que el lector necesita de un flujo de video para apagarlo. Lo cumple `MediaStream`. */
type VideoStream = { getTracks: () => { stop: () => void }[] };

type CameraSteps<Stream> = {
  /**
   * Pide el flujo de video, como `getUserMedia`: espera a que la persona conteste el permiso y rechaza
   * si lo niega. `null` si el navegador no tiene cómo pedirlo.
   */
  open: (() => Promise<Stream>) | null;
  /** Engancha el flujo al video y lo pone a andar. `false` si no hay video donde engancharlo. */
  attach: (stream: Stream) => Promise<boolean>;
  /** Arranca el sondeo (`startScanLoop`) y devuelve cómo detenerlo. */
  poll: () => () => void;
  /** Pinta el estado del lector. */
  show: (state: ScanState) => void;
  /** El texto de la cámara que no se puede usar. */
  cameraError: string;
};

/**
 * La cámara del lector (ADR-127): el flujo de video encendido y su sondeo. `stop` cancela también el
 * arranque que siga esperando el permiso: por eso `start` mira la tanda al volver de cada espera, y un
 * flujo que llega a un lector detenido se apaga ahí mismo. Nadie más podría apagarlo.
 *
 * `start` no se defiende de dos arranques en la misma tanda: eso lo impide `createStartGate`.
 */
export function createCamera<Stream extends VideoStream>(): {
  start: (steps: CameraSteps<Stream>) => Promise<void>;
  stop: () => void;
} {
  let stream: Stream | null = null;
  let stopPoll: (() => void) | null = null;
  // Cada `stop` abre una tanda. El arranque guarda la suya al empezar y la compara al volver de una espera.
  let round = 0;

  function turnOff(toStop: Stream | null): void {
    for (const track of toStop?.getTracks() ?? []) {
      track.stop();
    }
  }

  function stop(): void {
    round += 1;
    stopPoll?.();
    stopPoll = null;
    turnOff(stream);
    stream = null;
  }

  async function start({ open, attach, poll, show, cameraError }: CameraSteps<Stream>) {
    const roundAtStart = round;
    const stoppedSince = () => roundAtStart !== round;
    if (!open) {
      show({ kind: "error", message: cameraError });
      return;
    }
    let opened: Stream;
    try {
      opened = await open();
    } catch {
      show({ kind: "error", message: cameraError });
      return;
    }
    if (stoppedSince()) {
      // Lo detuvieron mientras el navegador pedía el permiso: este flujo no llegó a guardarse.
      turnOff(opened);
      return;
    }
    stream = opened;
    const attached = await attach(opened);
    if (stoppedSince()) {
      // Lo detuvieron mientras el video arrancaba: `stop` ya apagó este flujo.
      return;
    }
    if (!attached) {
      stop();
      return;
    }
    show({ kind: "scanning" });
    stopPoll = poll();
  }

  return { start, stop };
}
