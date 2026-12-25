import "server-only";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";

export const QUOTES_PATH = "/admin/cotizaciones";

export async function requireQuotesActor() {
  const roles = await requireAdminAreaRoles(QUOTES_PATH);
  return {
    actor: roles.actor,
    grants: { isAdmin: roles.isAdmin, ledCommitteeIds: roles.ledCommittees.map((row) => row.id) },
  };
}
