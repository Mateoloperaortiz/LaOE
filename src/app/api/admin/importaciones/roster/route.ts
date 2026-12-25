import { actorContext } from "@/app/_lib/actor";
import { adminActor, answerCommand } from "@/app/api/_lib/json-route";
import { createRosterPreviewAs, ROSTER_MAX_BYTES } from "@/modules/people";
import { t } from "@/shared/copy";

// Paso 1 del asistente del roster (ADR-034): el archivo (menos de 5 MB) llega al servidor, que lo guarda
// en el bucket privado, lo lee y deja la vista previa en un ImportJob.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await adminActor();
  if (actor instanceof Response) return actor;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const termId = form?.get("termId");
  if (!(file instanceof File) || typeof termId !== "string" || !termId) {
    return Response.json({ error: t("T-488") }, { status: 400 });
  }
  if (file.size === 0 || file.size > ROSTER_MAX_BYTES) {
    return Response.json({ error: t("T-488") }, { status: 400 });
  }
  return answerCommand(
    async () =>
      createRosterPreviewAs(await actorContext(actor), {
        filename: file.name,
        contentType: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
        termId,
      }),
    201,
  );
}
