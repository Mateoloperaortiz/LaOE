const MEMO_MS = 3000;

/** El último resultado de cada clave durante 3 segundos (ADR-090), con la consulta en curso
 *  compartida: muchas pantallas sondeando cuestan una consulta cada 3 s. */
export function publicMemo<T>() {
  const memo = new Map<string, { at: number; value: Promise<T> }>();
  return {
    read(key: string, now: Date, load: () => Promise<T>): Promise<T> {
      const at = now.getTime();
      const cached = memo.get(key);
      if (cached && at - cached.at < MEMO_MS) return cached.value;
      const value = load();
      // La clave la escribe quien pide: sin soltar lo vencido, cada una que no existe dejaría una
      // entrada hasta el reinicio (ADR-122).
      for (const [other, entry] of memo) {
        if (at - entry.at >= MEMO_MS) memo.delete(other);
      }
      memo.set(key, { at, value });
      value.catch(() => memo.delete(key));
      return value;
    },
    /** Vacía el memo y dice cuántas entradas tenía. */
    clear(): number {
      const held = memo.size;
      memo.clear();
      return held;
    },
  };
}
