/** Cuántas páginas ocupa una lista: una lista vacía tiene una, la que dice que está vacía. */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
