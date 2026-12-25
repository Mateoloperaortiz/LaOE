import { committeeAccess } from "@/app/_authz/committee";
import { getActor } from "@/modules/identity";
import type { CommitteeCapability } from "@/modules/people";

/** Quién sube un archivo a nombre de un comité, o la respuesta de quien no puede. */
export async function committeeUploader(
  slug: string,
  capability: CommitteeCapability,
): Promise<{ personId: string; committeeId: string } | Response> {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401 });
  const access = await committeeAccess(actor, slug);
  if (!access?.capabilities.has(capability)) return new Response(null, { status: 403 });
  return { personId: actor.personId, committeeId: access.roster.committee.id };
}
