import { canOperateOccasion } from "@/app/_authz/occasion";
import { getActor } from "@/modules/identity";
import { getOccasion, listPolls, listPollsForMember } from "@/modules/participation";
import { sseResponse } from "@/shared/lib/sse";

// Las consultas de una asamblea en vivo (ADR-179, ADR-180, ADR-181): la consola (`vista=consola`)
// exige permiso de operación y trae también los borradores; el proyector (`vista=proyector`) exige
// el mismo permiso y excluye borradores; la vista por defecto es la del miembro presente (también
// cuando quien opera vota desde su celular), sin borradores y con su marca `voted`.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: RouteContext<"/api/asambleas/[id]/vivo">) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) {
    return Response.json({ error: "sin sesión" }, { status: 401 });
  }
  if (actor.access !== "MEMBER") {
    return new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
  }
  const occasion = await getOccasion(id);
  if (!occasion || occasion.kind !== "ASSEMBLY") {
    return Response.json({ error: "no existe" }, { status: 404 });
  }
  const vista = new URL(request.url).searchParams.get("vista");
  if (vista === "consola" || vista === "proyector") {
    if (!(await canOperateOccasion(actor, occasion))) {
      return new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
    }
    return sseResponse(request, () =>
      vista === "consola" ? listPolls(id, { includeDrafts: true }) : listPolls(id),
    );
  }
  return sseResponse(request, async () => (await listPollsForMember(actor.personId, id)).polls);
}
