import { AppState } from "react-native";

/** Repite `run` solo con la app a la vista; cada vez que vuelve, la espera empieza de cero. */
export function everyWhileActive(run: () => void, ms: number) {
  let interval: ReturnType<typeof setInterval> | undefined;
  function restart() {
    clearInterval(interval);
    if (AppState.currentState === "active") interval = setInterval(run, ms);
  }
  restart();
  const sub = AppState.addEventListener("change", restart);
  return () => {
    clearInterval(interval);
    sub.remove();
  };
}

/** Corre `enter` cada vez que la app vuelve a estar a la vista y `leave` cuando deja de estarlo. */
export function onForeground(enter: () => void, leave?: () => void) {
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") enter();
    else leave?.();
  });
  return () => sub.remove();
}
