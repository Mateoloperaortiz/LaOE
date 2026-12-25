"use client";

import { useRouter } from "next/navigation";
import { type RefObject, useEffect, useRef, useState, useTransition } from "react";
import { type ClientCopyCode, t } from "@/shared/copy/client";

/**
 * Los pedidos de un juego a la casa, de a uno. Si la respuesta se pierde conserva en `retry` la
 * solicitud exacta, y la suelta cuando la casa contesta: repetir el mismo `requestId` no acredita dos
 * veces.
 */
export function useGameRequest<Request>(lostCopy: ClientCopyCode) {
  const busy = useRef(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState<Request | null>(null);
  const [sending, setSending] = useState<Request | null>(null);
  const [pending, startTransition] = useTransition();

  function ask(work: () => Promise<void>, request: Request | null = null) {
    if (busy.current) return;
    busy.current = true;
    setMessage("");
    setSending(request);
    startTransition(async () => {
      try {
        await work();
        if (request) setRetry(null);
      } catch {
        if (request) setRetry(request);
        setMessage(t(lostCopy));
      } finally {
        busy.current = false;
        setSending(null);
      }
    });
  }

  return { busy, message, setMessage, retry, setRetry, sending, pending, ask };
}

/**
 * `true` cuando se acaba el día del juego. Al volver a la pestaña pide a la casa el estado actual.
 * Con `byClock` lo decide la hora, que se mira al vencer el temporizador y también al volver.
 */
function useNewDay(
  nextAvailableAt: string,
  busy: RefObject<boolean>,
  { byClock = false } = {},
): boolean {
  const router = useRouter();
  const [newDay, setNewDay] = useState(false);
  useEffect(() => {
    const end = Date.parse(nextAvailableAt);
    const checkClock = () => {
      if (Date.now() >= end) setNewDay(true);
    };
    const timer = setTimeout(
      byClock ? checkClock : () => setNewDay(true),
      Math.max(0, end - Date.now()),
    );
    const sync = () => {
      if (byClock) checkClock();
      if (!busy.current && document.visibilityState === "visible") router.refresh();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [nextAvailableAt, router, busy, byClock]);
  return newDay;
}

/** La partida única del día, con lo que se va escribiendo y si todavía se puede jugar. */
export function useDailyGame<Request, Game>(
  initial: { game: Game | null; availability: string; nextAvailableAt: string },
  lostCopy: ClientCopyCode,
  options?: { byClock: boolean },
) {
  const request = useGameRequest<Request>(lostCopy);
  const newDay = useNewDay(initial.nextAvailableAt, request.busy, options);
  const [game, setGame] = useState(initial.game);
  const [draft, setDraft] = useState("");
  const [blocked, setBlocked] = useState(false);
  const canPlay = initial.availability === "AVAILABLE" && !blocked && !newDay;
  return { ...request, newDay, game, setGame, draft, setDraft, blocked, setBlocked, canPlay };
}

/**
 * La partida de un tablero (Sudoku y 2048). Retoma la que quedó abierta en la casa y pregunta antes
 * de seguirla (`resuming`). `restore` va fuera del componente: es dependencia del efecto.
 */
export function useBoardGame<
  Request,
  Live extends { run: { id: string } },
  Finished extends { points: number },
>(
  initial: { open: Live["run"] | null; credited: Finished | null },
  restore: (run: Live["run"]) => Live,
) {
  const { open } = initial;
  const request = useGameRequest<Request>("T-2662");
  // Evita que un refresco del servidor reabra el aviso sobre la partida que se está jugando.
  const adopted = useRef<string | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [resuming, setResuming] = useState(false);
  const [done, setDone] = useState<Finished | null>(null);
  const [announce, setAnnounce] = useState("");
  const [creditedToday, setCreditedToday] = useState(initial.credited !== null);

  useEffect(() => {
    if (!open || adopted.current === open.id) return;
    adopted.current = open.id;
    setLive(restore(open));
    setResuming(true);
  }, [open, restore]);

  function startRun(run: Live["run"]) {
    adopted.current = run.id;
    setLive(restore(run));
    setResuming(false);
  }

  function finishRun(run: Finished) {
    setLive(null);
    setDone(run);
    if (run.points > 0) setCreditedToday(true);
  }

  return {
    ...request,
    live,
    setLive,
    /** La partida está en el tablero: ni a la espera de retomarla ni terminada. */
    playing: live !== null && !resuming && !done,
    resuming,
    setResuming,
    startRun,
    finishRun,
    done,
    setDone,
    announce,
    setAnnounce,
    creditedToday,
  };
}
