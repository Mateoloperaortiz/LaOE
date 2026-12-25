import "server-only";
import { redirect } from "next/navigation";
import {
  type Actor,
  assertAdmin,
  ForbiddenError,
  getActor,
  hasRecentStepUp,
} from "@/modules/identity";

/** ADMIN para una acción de servidor: sin sesión va a ingresar y sin permiso, a Mi OE. */
export async function requireAdminForAction(returnTo: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(`/ingresar?next=${encodeURIComponent(returnTo)}`);
  try {
    assertAdmin(actor);
  } catch (error) {
    if (error instanceof ForbiddenError) redirect("/app");
    throw error;
  }
  return actor;
}

/** El paso de seguridad reciente; sin él va a confirmarlo y vuelve a `returnTo`. */
export function requireStepUpForAction(actor: Actor, returnTo: string): void {
  if (!hasRecentStepUp(actor)) {
    redirect(`/ingresar/paso?next=${encodeURIComponent(returnTo)}`);
  }
}
