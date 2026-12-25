import { getPeopleByIds, listCommitteesByIds } from "@/modules/people";

// Los nombres de personas y comités por id, para las lecturas que los muestran.

export type NameOf = (id: string | null | undefined) => string;

function distinctIds(ids: ReadonlyArray<string | null>): string[] {
  return [...new Set(ids.filter((id) => id !== null))];
}

/** El nombre de cada comité; vacío si no tiene o no está. */
export async function loadCommitteeNames(ids: ReadonlyArray<string | null>): Promise<NameOf> {
  const committees = await listCommitteesByIds(distinctIds(ids));
  const names = new Map(committees.map((item) => [item.id, item.name]));
  return (id) => (id ? names.get(id) : undefined) ?? "";
}

/** El nombre de cada persona; vacío si no tiene o no está. */
export async function loadPersonNames(ids: ReadonlyArray<string | null>): Promise<NameOf> {
  const people = await getPeopleByIds(distinctIds(ids));
  return (id) => (id ? people.get(id)?.fullName : undefined) ?? "";
}
