import { notFound } from "next/navigation";
import { getEdition } from "@/modules/events";

const ID = /^[a-z0-9-]{10,40}$/;

export async function findEdition(editionId: string) {
  return ID.test(editionId) ? getEdition(editionId) : null;
}

/** La edición de la ruta; 404 si no existe o no es de ese evento. */
export async function requireEdition(eventId: string, editionId: string) {
  const edition = await findEdition(editionId);
  if (!edition || edition.eventId !== eventId) notFound();
  return edition;
}
