import { notFound } from "next/navigation";
import { isRecordId } from "@/app/_ui/record-id";
import { getEdition } from "@/modules/events";

export async function findEdition(editionId: string) {
  return isRecordId(editionId) ? getEdition(editionId) : null;
}

/** La edición de la ruta; 404 si no existe o no es de ese evento. */
export async function requireEdition(eventId: string, editionId: string) {
  const edition = await findEdition(editionId);
  if (!edition || edition.eventId !== eventId) notFound();
  return edition;
}
