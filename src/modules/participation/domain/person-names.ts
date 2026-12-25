import type { getPeopleByIds } from "@/modules/people";

type People = Awaited<ReturnType<typeof getPeopleByIds>>;

export function nameOf(people: People, id: string): string {
  return people.get(id)?.fullName.trim() ?? "";
}

export function contactOf(people: People, id: string): { personName: string; email: string } {
  return { personName: nameOf(people, id), email: people.get(id)?.email ?? "" };
}
