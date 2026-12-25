import { getEnv } from "@/env";
import { type Actor, alumniMayOpen, getActor } from "@/modules/identity";
import { hasLiveConsent } from "@/modules/people";
import { t } from "@/shared/copy";

export function mobileJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

/** Un cliente nativo no manda Origin. Un navegador solo puede escribir desde la propia casa. */
export function mobileWriteAllowed(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (
    (site && site !== "same-origin" && site !== "none") ||
    (origin !== null && origin !== new URL(getEnv().APP_URL).origin)
  ) {
    return false;
  }
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  return (
    request.method === "DELETE" || (request.method === "POST" && contentType === "application/json")
  );
}

/** La ruta es el destino resuelto por el servidor; el llamador aplica además los permisos del recurso. */
export async function mobileActor(path: string): Promise<Actor | Response> {
  const actor = await getActor();
  if (!actor) return mobileJson({ error: t("T-051") }, 401);
  // La descarga propia, su paso de seguridad y la solicitud de eliminación son derechos del titular
  // incluso si todavía no autorizó el tratamiento (ADR-048).
  if (["/autorizacion", "/app/ajustes/privacidad", "/app/ajustes/verificar"].includes(path)) {
    return actor;
  }
  if (!(await hasLiveConsent(actor.personId, "MEMBERSHIP"))) {
    return mobileJson({ error: t("T-2085"), path: "/autorizacion" }, 428);
  }
  if (actor.access === "ALUMNI" && !alumniMayOpen(path)) {
    return mobileJson({ error: t("T-412"), path: "/app/egresados" }, 403);
  }
  return actor;
}

/** Quién escribe en una ruta fija: el permiso de escribir se mira antes que la sesión. */
export async function mobileWriter(request: Request, path: string): Promise<Actor | Response> {
  return mobileWriteAllowed(request) ? mobileActor(path) : mobileJson({ error: t("T-412") }, 403);
}
