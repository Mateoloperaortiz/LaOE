const locks = new Map<string, Promise<unknown>>();

/** Los trabajos con la misma clave corren uno tras otro, aunque los pidan componentes distintos. */
export function withLock<T>(key: string, run: () => Promise<T>): Promise<T> {
  const next = (locks.get(key) ?? Promise.resolve()).catch(() => undefined).then(run);
  locks.set(key, next);
  const release = () => {
    if (locks.get(key) === next) locks.delete(key);
  };
  void next.then(release, release);
  return next;
}
