import { getPublicMediaRef, type MediaRef } from "@/modules/content";
import type { PublicEdition, PublicEvent } from "@/modules/events";

/** La portada publicada de un evento o de una edición. */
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

/** Ya pasó cuando terminó (o empezó, si no tiene fin). */
export function isPastEdition(edition: PublicEdition, now: Date): boolean {
  return (edition.endsAt ?? edition.startsAt).getTime() < now.getTime();
}
