/** Los ids que hay, sin repetir y en el orden en que llegan. */
export function uniqueIds(ids: Iterable<string | null | undefined>): string[] {
  const found = new Set<string>();
  for (const id of ids) {
    if (id) found.add(id);
  }
  return [...found];
}
