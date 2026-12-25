import { adminActor, answerCommand, readBody } from "@/app/api/_lib/json-route";
import { prepareDocumentSchema, prepareDocumentUpload } from "@/modules/content";

// Paso 1 de la subida de un PDF de normativa (ADR-034): ADMIN pide un POST prefirmado.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await adminActor();
  if (actor instanceof Response) return actor;
  const input = await readBody(request, prepareDocumentSchema);
  if (input instanceof Response) return input;
  return answerCommand(() => prepareDocumentUpload(input));
}
