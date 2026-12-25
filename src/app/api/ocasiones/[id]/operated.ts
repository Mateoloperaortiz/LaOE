import { canOperateOccasion } from "@/app/_authz/occasion";
import { getActor } from "@/modules/identity";
import { getOccasion, type OccasionRow } from "@/modules/participation";

export async function operatedOccasion(id: string): Promise<OccasionRow | Response> {
  const actor = await getActor();
  if (!actor) return Response.json({ error: "sin sesión" }, { status: 401 });
  const occasion = await getOccasion(id);
  if (!occasion) return Response.json({ error: "no existe" }, { status: 404 });
  return (await canOperateOccasion(actor, occasion))
    ? occasion
    : Response.json({ error: "sin permiso" }, { status: 403 });
}
