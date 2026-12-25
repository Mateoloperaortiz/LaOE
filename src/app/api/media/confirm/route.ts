import { actorContext } from "@/app/_lib/actor";
import { adminOnly, answerCommand, readBody, signedInActor } from "@/app/api/_lib/json-route";
import { confirmUploadAs, confirmUploadSchema, type UploadScope } from "@/modules/content";
import { lockPersonAnonymization } from "@/modules/people";

// Paso 2 de la subida directa (ADR-022): comprueba el objeto, registra el medio y encola las
// variantes. Qué clave se confirma lo decide el comando, no el propósito que mande el cliente. La
// ruta le pasa la lectura de la persona bajo candado, que `content` no puede pedirle a `people`: la
// foto propia de una persona anonimizada no se confirma (ADR-116).

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await signedInActor();
  if (actor instanceof Response) return actor;
  const input = await readBody(request, confirmUploadSchema);
  if (input instanceof Response) return input;
  // Respuesta temprana para quien declara un medio sin ser ADMIN; la regla la aplica el comando.
  if (!actor.isAdmin && input.purpose !== "photo") return adminOnly();
  const scope: UploadScope = actor.isAdmin ? { by: "ADMIN" } : { by: "SELF" };
  return answerCommand(
    async () =>
      confirmUploadAs(await actorContext(actor), input, scope, {
        lockOwner: lockPersonAnonymization,
      }),
    201,
  );
}
