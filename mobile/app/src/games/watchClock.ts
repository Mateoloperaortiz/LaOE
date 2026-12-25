/** Tiempo de observación de una ronda, contando sólo los intervalos en que está visible. */
export function watchClock(duration: number) {
  let remaining = duration;
  let started: number | null = null;
  function left(now: number) {
    return Math.max(0, remaining - (started === null ? 0 : Math.max(0, now - started)));
  }
  return {
    left,
    visible(now: number) {
      if (started === null) started = now;
    },
    hidden(now: number) {
      remaining = left(now);
      started = null;
    },
  };
}
