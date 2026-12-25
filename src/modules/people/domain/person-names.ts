/** El nombre de una de las personas de `getPeopleByIds`, o vacío si no está. */
export function personNameOf(
  people: ReadonlyMap<string, { fullName: string }>,
  id: string,
): string {
  return people.get(id)?.fullName.trim() ?? "";
}

/** Su nombre y su correo, como van en una lista o en un exporte. */
export function personContactOf(
  people: ReadonlyMap<string, { fullName: string; email: string }>,
  id: string,
): { personName: string; email: string } {
  return { personName: personNameOf(people, id), email: people.get(id)?.email ?? "" };
}
