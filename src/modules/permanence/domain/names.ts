import { getPeopleByIds, listCommitteesByIds } from "@/modules/people";

/** El nombre de ese id; vacío si no tiene o no está. */
export type NameOf = (id: string | null | undefined) => string;

export async function loadCommitteeNames(ids: ReadonlyArray<string | null>): Promise<NameOf> {
  const committees = await listCommitteesByIds(ids);
  const names = new Map(committees.map((item) => [item.id, item.name]));
  return (id) => (id ? names.get(id) : undefined) ?? "";
}

export async function loadPersonNames(ids: ReadonlyArray<string | null>): Promise<NameOf> {
  const people = await getPeopleByIds(ids);
  return (id) => (id ? people.get(id)?.fullName : undefined) ?? "";
}
