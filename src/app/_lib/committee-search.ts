import { stripAccents } from "@/shared/lib/accents";

const fold = (value: string) => stripAccents(value).toLocaleLowerCase("es");

/** Un comité coincide por su nombre o su sigla, sin acentos ni mayúsculas. */
export function matchesCommittee(
  { name, slug }: { name: string; slug: string },
  query: string,
): boolean {
  return fold(`${name} ${slug}`).includes(fold(query));
}
