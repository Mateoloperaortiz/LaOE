/** El nombre de una persona de `personNames`, o la raya si no hay nadie. */
export function personName(
  names: ReadonlyMap<string, string>,
  personId: string | null | undefined,
): string {
  return names.get(personId ?? "") ?? "—";
}
