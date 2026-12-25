/** El primero de una lista que no puede venir vacía. */
export function first<T>(items: readonly T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error("La lista vino vacía");
  return item;
}
