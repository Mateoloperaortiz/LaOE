import { NO_STORE } from "@/app/api/_lib/json-route";
import { buildLiveSnapshot } from "@/modules/participation";
import { operatedOccasion } from "../operated";

// Contador en vivo de la consola (ADR-035): JSON sin caché para quien opera la ocasión.

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: RouteContext<"/api/ocasiones/[id]/live">) {
  const occasion = await operatedOccasion((await params).id);
  if (occasion instanceof Response) return occasion;
  const snapshot = await buildLiveSnapshot(occasion);
  return Response.json(snapshot, { headers: NO_STORE });
}
