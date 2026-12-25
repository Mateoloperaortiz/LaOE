import { getPublicMediaRef, type MediaRef } from "@/modules/content";
import type { PublicEdition, PublicEvent } from "@/modules/events";

export function coverOf({ coverAssetId }: { coverAssetId: string | null }) {
  return coverAssetId ? getPublicMediaRef(coverAssetId) : null;
}

export type EventWithCover = PublicEvent & { cover: MediaRef | null };

export function withCovers(events: PublicEvent[]): Promise<EventWithCover[]> {
  return Promise.all(events.map(async (event) => ({ ...event, cover: await coverOf(event) })));
}

export function editionPath(edition: PublicEdition): string {
  return `/eventos/${edition.event.slug}/${edition.slug}`;
}

export function isPastEdition(edition: PublicEdition, now: Date): boolean {
  return (edition.endsAt ?? edition.startsAt).getTime() < now.getTime();
}
