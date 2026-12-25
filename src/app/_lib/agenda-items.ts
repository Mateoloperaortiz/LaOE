import type { MemberEdition } from "@/modules/events";
import { OCCASION_CATEGORIES, type OccasionRow } from "@/modules/participation";
import { tLabels, tList } from "@/shared/copy";

export type AgendaItem = {
  key: string;
  title: string;
  label: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string;
  description: string;
} & ({ occasion: OccasionRow; edition?: never } | { edition: MemberEdition; occasion?: never });

export function agendaItems(occasions: OccasionRow[], editions: MemberEdition[]): AgendaItem[] {
  const categories = tLabels("T-521", OCCASION_CATEGORIES);
  return [
    ...occasions.map((occasion) => ({
      key: `ocasion-${occasion.id}`,
      title: occasion.title,
      label:
        occasion.kind === "ASSEMBLY" ? tList("T-522")[1] : (categories[occasion.category] ?? ""),
      startsAt: occasion.startsAt,
      endsAt: occasion.endsAt,
      location: occasion.location,
      description: occasion.description,
      occasion,
    })),
    ...editions.map((edition) => ({
      key: `edicion-${edition.id}`,
      title: edition.name,
      label: edition.event.name,
      startsAt: edition.startsAt,
      endsAt: edition.endsAt,
      location: edition.location,
      description: edition.description,
      edition,
    })),
  ].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
