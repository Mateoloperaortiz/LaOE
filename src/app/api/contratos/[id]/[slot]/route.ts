import { adminAreaRoles } from "@/app/_authz/admin-area";
import { decidesAs } from "@/app/_authz/seats";
import { CONTRACT_FILE_SLOTS, contractFileUrl } from "@/modules/finance";
import { getActor } from "@/modules/identity";
import { isGeneratedId } from "@/shared/lib/record-id";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/contratos/[id]/[slot]">,
) {
  const headers = { "Cache-Control": "private, no-store" };
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401, headers });
  const { id, slot } = await params;
  const field = CONTRACT_FILE_SLOTS.find((value) => value === slot);
  if (!field || !isGeneratedId(id)) return new Response(null, { status: 404, headers });
  const roles = await adminAreaRoles(actor);
  const url = await contractFileUrl(id, field, {
    personId: actor.personId,
    all: roles.isAdmin || decidesAs(roles, "PRESIDENT", "VP_FINANCE"),
    committees: roles.committees
      .filter((c) => c.capabilities.includes("FINANCE"))
      .map((c) => c.committee.id),
  });
  return url
    ? new Response(null, { status: 302, headers: { ...headers, location: url } })
    : new Response(null, { status: 404, headers });
}
