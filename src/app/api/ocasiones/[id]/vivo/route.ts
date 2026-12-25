import { buildLiveSnapshot, getOccasion } from "@/modules/participation";
import { sseResponse } from "@/shared/lib/sse";
import { operatedOccasion } from "../operated";

// La consola en vivo por SSE (ADR-179): el mismo estado de `/live`, mandado cuando cambia. Exige el
// permiso de operar la ocasión al abrir; si la ocasión deja de existir, el flujo se cierra.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: RouteContext<"/api/ocasiones/[id]/vivo">) {
  const { id } = await params;
  const occasion = await operatedOccasion(id);
  if (occasion instanceof Response) return occasion;
  return sseResponse(request, async () => {
    const current = await getOccasion(id);
    if (!current) throw new Error("la ocasión ya no existe");
    return buildLiveSnapshot(current);
  });
}
