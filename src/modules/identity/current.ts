import { cache } from "react";
import { SESSION_COOKIE } from "./cookie";
import type { Actor } from "./domain/actor";
import { ALUMNI_HOME, alumniMayOpen } from "./domain/alumni-routes";
import { canOperate } from "./domain/guards";
import { findSessionByToken, resolveActor, touchSession } from "./domain/session";

// El actor del request, resuelto una sola vez (ADR-011). Aquí sí se leen cookies; el dominio nunca.

export const getActor = cache(async (): Promise<Actor | null> => {
  // El API público también se usa en jobs Node. Next solo se carga al atender un request.
  const { cookies } = await import("next/headers");
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }
  const actor = await resolveActor(token);
  if (actor) {
    const record = await findSessionByToken(token);
    if (record) {
      await touchSession(record);
    }
  }
  return actor;
});

/** A dónde va quien no tiene sesión, para volver a `nextPath` cuando entre. */
export function loginUrl(nextPath: string): string {
  return `/ingresar?next=${encodeURIComponent(nextPath)}`;
}

/** A dónde va quien debe confirmar que es él antes de una operación sensible. */
export function stepUpUrl(nextPath: string): string {
  return `/ingresar/paso?next=${encodeURIComponent(nextPath)}`;
}

async function redirectRequest(path: string): Promise<never> {
  const { redirect } = await import("next/navigation");
  return redirect(path);
}

/**
 * Para el marco de Mi OE: sin sesión válida, a /ingresar y vuelve. No mira la ruta, porque el layout
 * no la conoce: cada página la dice con `requireActor`.
 */
export async function requireSignedIn(nextPath: string): Promise<Actor> {
  const actor = await getActor();
  if (!actor) {
    return redirectRequest(loginUrl(nextPath));
  }
  return actor;
}

/**
 * Para páginas: sin sesión válida, a /ingresar y vuelve. Un egresado (ADR-184) entra solo a las
 * rutas de su red; cualquier otra lo lleva a la de egresados.
 */
export async function requireActor(nextPath: string): Promise<Actor> {
  const actor = await requireSignedIn(nextPath);
  if (actor.access === "ALUMNI" && !alumniMayOpen(nextPath)) {
    return redirectRequest(ALUMNI_HOME);
  }
  return actor;
}

/**
 * Para las acciones de Mi OE que son de miembro: un egresado responde como sin sesión (ADR-184 regla
 * 4), así que la acción no llega al dominio aunque alguien arme el envío a mano.
 */
export async function getMemberActor(): Promise<Actor | null> {
  const actor = await getActor();
  return actor?.access === "MEMBER" ? actor : null;
}

/** Lo mismo, llevando a /ingresar a quien no es miembro; vuelve a `nextPath`. */
export async function requireMemberActor(nextPath: string): Promise<Actor> {
  return (await getMemberActor()) ?? redirectRequest(loginUrl(nextPath));
}

/**
 * Para el área de administración: sin permiso ADMIN, a Mi OE. Misma regla que `assertAdmin`: una
 * concesión guardada no habilita operaciones mientras la persona está en licencia (ADR-082).
 */
export async function requireAdminActor(nextPath = "/admin"): Promise<Actor> {
  const actor = await requireActor(nextPath);
  if (!canOperate(actor) || !actor.isAdmin) {
    return redirectRequest("/app");
  }
  return actor;
}

/** Para el panel de la junta (ADR-036): ADMIN o BOARD. */
export async function requireBoardActor(nextPath = "/admin/junta"): Promise<Actor> {
  const actor = await requireActor(nextPath);
  if (!actor.isAdmin && !actor.permissions.some((item) => item.code === "BOARD")) {
    return redirectRequest("/app");
  }
  return actor;
}
