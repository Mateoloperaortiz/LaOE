import "server-only";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";

export const base = "/admin/cotizaciones";

export async function financeAccess() {
  const roles = await requireAdminAreaRoles(base);
  return {
    actor: roles.actor,
    grants: { isAdmin: roles.isAdmin, ledCommitteeIds: roles.ledCommittees.map((row) => row.id) },
  };
}
