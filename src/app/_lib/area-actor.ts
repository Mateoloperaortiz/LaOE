import "server-only";
import { requireAdminAreaRoles } from "@/app/_authz/admin-area";
import { actorContext, type CommandActor } from "./actor";

/**
 * Cualquier rol del admin y el actor del comando en un paso: para las actions donde quién puede lo
 * decide el dominio, por el cargo.
 */
export async function requireAreaContext(returnTo: string): Promise<CommandActor> {
  return actorContext((await requireAdminAreaRoles(returnTo)).actor);
}
