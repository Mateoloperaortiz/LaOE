import type { ReactNode } from "react";
import { t } from "@/shared/copy";

export function FoundPeople<Person>({
  q,
  people,
  children,
}: {
  q: string;
  people: readonly Person[];
  /** El `<li>` de cada persona. */
  children: (person: Person) => ReactNode;
}) {
  if (!q) return null;
  if (people.length === 0) return <p className="text-tinta-suave">{t("T-600")}</p>;
  return <ul className="flex list-none flex-col gap-2 p-0">{people.map(children)}</ul>;
}
