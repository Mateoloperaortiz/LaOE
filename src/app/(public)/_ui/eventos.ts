import { getPublicMediaRef, type MediaRef } from "@/modules/content";
import type { PublicEdition, PublicEvent } from "@/modules/events";

/** La portada publicada de un evento o de una edición. */
export function portadaDe({ coverAssetId }: { coverAssetId: string | null }) {
  return coverAssetId ? getPublicMediaRef(coverAssetId) : null;
}

export type EventoConPortada = PublicEvent & { portada: MediaRef | null };

export function conPortadas(eventos: PublicEvent[]): Promise<EventoConPortada[]> {
  return Promise.all(
    eventos.map(async (evento) => ({ ...evento, portada: await portadaDe(evento) })),
  );
}

export function rutaEdicion(edicion: PublicEdition): string {
  return `/eventos/${edicion.event.slug}/${edicion.slug}`;
}

/** Ya pasó cuando terminó (o empezó, si no tiene fin). */
export function edicionPasada(edicion: PublicEdition, now: Date): boolean {
  return (edicion.endsAt ?? edicion.startsAt).getTime() < now.getTime();
}
