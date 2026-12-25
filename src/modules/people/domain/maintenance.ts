import { and, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { deletePhotosFor, listPhotoOwners } from "@/modules/content";
import { person } from "../schema";

/**
 * Borra las fotos propias de quien ya fue anonimizado (ADR-116) y que el handler de
 * `person.anonymized` no alcanzó. `deletePhotosFor` es repetible: no choca con un aviso que llegue a la
 * vez. Devuelve cuántas fotos borró.
 */
export async function prunePhotosOfAnonymized(): Promise<number> {
  const owners = await listPhotoOwners();
  if (owners.length === 0) {
    return 0;
  }
  const anonymized = await getDb()
    .select({ id: person.id })
    .from(person)
    .where(and(inArray(person.id, owners), isNotNull(person.anonymizedAt)));
  let photos = 0;
  for (const { id } of anonymized) {
    photos += await deletePhotosFor(id);
  }
  return photos;
}
