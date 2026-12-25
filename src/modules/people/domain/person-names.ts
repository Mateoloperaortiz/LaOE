/** Vacío si no está. */
export function personNameOf(
  people: ReadonlyMap<string, { fullName: string }>,
  id: string,
): string {
  return people.get(id)?.fullName.trim() ?? "";
}

export function personContactOf(
  people: ReadonlyMap<string, { fullName: string; email: string }>,
  id: string,
): { personName: string; email: string } {
  return { personName: personNameOf(people, id), email: people.get(id)?.email ?? "" };
}
