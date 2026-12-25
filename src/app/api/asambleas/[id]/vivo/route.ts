import { canOperateOccasion } from "@/app/_authz/occasion";
import { NO_STORE } from "@/app/api/_lib/json-route";
import { getActor } from "@/modules/identity";
import { getOccasion, listPolls, listPollsForMember } from "@/modules/participation";
import { sseResponse } from "@/shared/lib/sse";

// Las consultas de una asamblea en vivo (ADR-179 a ADR-181). `consola` y `proyector` exigen permiso
// de operación, y solo la consola trae borradores; por defecto responde la vista del miembro
// presente, con su marca `voted`.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: RouteContext<"/api/asambleas/[id]/vivo">) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) {
    return Response.json({ error: "sin sesión" }, { status: 401 });
  }
  if (actor.access !== "MEMBER") {
    return new Response(null, { status: 403, headers: NO_STORE });
  }
  const occasion = await getOccasion(id);
  if (!occasion || occasion.kind !== "ASSEMBLY") {
    return Response.json({ error: "no existe" }, { status: 404 });
  }
  const vista = new URL(request.url).searchParams.get("vista");
  if (vista === "consola" || vista === "proyector") {
    if (!(await canOperateOccasion(actor, occasion))) {
      return new Response(null, { status: 403, headers: NO_STORE });
    }
    return sseResponse(request, () =>
      vista === "consola" ? listPolls(id, { includeDrafts: true }) : listPolls(id),
    );
  }
  return sseResponse(request, async () => (await listPollsForMember(actor.personId, id)).polls);
}
