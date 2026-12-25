import { type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AppState } from "react-native";
import { ApiError, errorMessage, request, type Screen } from "../api";
import { refreshLoanReminders } from "../logistics/loanReminders";
import { useJudgeUpdates } from "../operations/FieldTimer";
import { useAssemblyUpdates } from "../useAssemblyUpdates";

/** Rutas a las que la casa puede mandar cuando niega una pantalla. */
const gates: Record<number, string> = { 428: "/autorizacion", 403: "/app/egresados" };

type Options = {
  path: string;
  /** La ruta que se pide; puede llevar menos o más parámetros que `path`. */
  requestPath: string;
  focused: boolean;
  open: (path: string) => void;
  refreshRef?: Ref<() => void>;
};

/** Pide la pantalla y la repite al volver a la app o cuando cambia algo en vivo. */
export function useScreen({ path, requestPath, focused, open, refreshRef }: Options) {
  const [screen, setScreen] = useState<Screen | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const activeRequest = useRef<AbortController | undefined>(undefined);
  const openRef = useRef(open);
  openRef.current = open;
  const refresh = useCallback(() => {
    if (!focused) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError(null);
    request<Screen>(`/api/mobile/screen?path=${encodeURIComponent(requestPath)}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setScreen(data);
        if (path.split("?")[0] === "/app/inventario" || data.delivery) refreshLoanReminders();
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError) {
          if ([401, 403, 404, 428].includes(err.status)) setScreen(null);
          if (err.path && err.path !== path && err.path === gates[err.status]) {
            openRef.current(err.path);
            return;
          }
        }
        setError(errorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  }, [path, requestPath, focused]);
  useImperativeHandle(refreshRef, () => refresh, [refresh]);
  useEffect(() => {
    if (!focused) return;
    refresh();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      listener.remove();
      activeRequest.current?.abort();
    };
  }, [focused, refresh]);
  useAssemblyUpdates(path, focused, refresh);
  useJudgeUpdates(path, focused, refresh);
  return { screen, loading, error, refresh };
}
export type LoadedScreen = ReturnType<typeof useScreen>;
