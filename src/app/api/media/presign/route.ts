import { adminOnly, answerCommand, readBody, signedInActor } from "@/app/api/_lib/json-route";
import { prepareUpload, prepareUploadSchema } from "@/modules/content";

// Paso 1 de la subida directa (ADR-022): ADMIN pide un POST prefirmado con tipo y tamaño acotados.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await signedInActor();
  if (actor instanceof Response) return actor;
  const input = await readBody(request, prepareUploadSchema);
  if (input instanceof Response) return input;
  // La foto propia la sube cualquier persona con sesión (ADR-034); el resto, ADMIN.
  if (!actor.isAdmin && input.purpose !== "photo") return adminOnly();
  return answerCommand(() => prepareUpload(input, { personId: actor.personId }));
}
