import type { getPeopleByIds } from "@/modules/people";

export type People = Awaited<ReturnType<typeof getPeopleByIds>>;

export function personName(people: People, personId: string | null | undefined): string {
  return (personId ? people.get(personId)?.fullName : undefined) ?? "—";
}
