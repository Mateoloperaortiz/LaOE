import { z } from "zod";
import { answerCommand, readBody, signedInActor } from "@/app/api/_lib/json-route";
import { loadGamificationSettings, prepareEvidenceUpload } from "@/modules/participation";
import { getMembershipRef } from "@/modules/people";
import { t } from "@/shared/copy";

// Subida de evidencia de una misión (ADR-067): sesión, gamificación activa y membresía elegible; el
// POST prefirmado apunta a `evidence/<personId>/` con tipo y tamaño acotados.

export const dynamic = "force-dynamic";

const schema = z.object({
  contentType: z.string().trim().min(3).max(100),
  byteSize: z.number().int().positive(),
});

export async function POST(request: Request) {
  const actor = await signedInActor();
  if (actor instanceof Response) return actor;
  const input = await readBody(request, schema);
  if (input instanceof Response) return input;
  const settings = await loadGamificationSettings();
  if (!settings.enabled) {
    return Response.json({ error: t("T-2442") }, { status: 403 });
  }
  const membership = await getMembershipRef(actor.personId);
  if (!membership || (membership.status !== "ACTIVE" && membership.status !== "HONORARY")) {
    return Response.json({ error: t("T-2440") }, { status: 403 });
  }
  return answerCommand(() => prepareEvidenceUpload(input, { personId: actor.personId }));
}
