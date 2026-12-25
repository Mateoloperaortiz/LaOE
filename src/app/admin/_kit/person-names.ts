import { getPeopleByIds } from "@/modules/people";

/** El nombre de cada persona por su id; los ids vacíos o repetidos no cuentan. */
export async function personNames(
  ids: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const people = await getPeopleByIds([...new Set(ids.filter((id) => typeof id === "string"))]);
  return new Map([...people].map(([id, person]) => [id, person.fullName]));
}
