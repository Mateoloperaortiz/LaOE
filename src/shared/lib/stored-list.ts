/** Lee una lista que el navegador guardó como JSON; lo que no tenga la forma esperada se descarta. */
export function parseStoredList<T>(
  raw: string | null | undefined,
  isItem: (item: Partial<Record<keyof T, unknown>>) => boolean,
): T[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter((item) => item && isItem(item)) : [];
  } catch {
    return [];
  }
}
