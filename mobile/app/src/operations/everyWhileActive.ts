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
