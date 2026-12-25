import { getPeopleByIds } from "@/modules/people";
import { uniqueIds } from "@/shared/lib/unique-ids";

/** El nombre de cada persona por su id; los ids vacíos o repetidos no cuentan. */
export async function personNames(
  ids: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const people = await getPeopleByIds(uniqueIds(ids));
  return new Map([...people].map(([id, person]) => [id, person.fullName]));
}
