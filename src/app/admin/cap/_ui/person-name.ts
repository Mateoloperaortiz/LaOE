export function personName(
  names: ReadonlyMap<string, string>,
  personId: string | null | undefined,
): string {
  return names.get(personId ?? "") ?? "—";
}
