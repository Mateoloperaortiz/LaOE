import { actorContext } from "@/app/_lib/actor";
import { adminActor, answerCommand, readBody } from "@/app/api/_lib/json-route";
import { confirmDocumentAs, confirmDocumentSchema } from "@/modules/content";

// Paso 2 de la subida de un PDF: comprueba el objeto, calcula el sha256 y registra el documento.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await adminActor();
  if (actor instanceof Response) return actor;
  const input = await readBody(request, confirmDocumentSchema);
  if (input instanceof Response) return input;
  return answerCommand(async () => confirmDocumentAs(await actorContext(actor), input), 201);
}
