import type { z } from "zod";
import { rejectionMessage } from "@/app/_lib/action";
import { type Actor, getActor } from "@/modules/identity";

// Los pasos de una ruta del navegador que ejecuta un comando: quién es, si puede, qué manda y qué
// responde. Cada paso devuelve su valor o la respuesta con que la ruta termina.

export const NO_STORE = { "cache-control": "no-store" };

export async function signedInActor(): Promise<Actor | Response> {
  return (await getActor()) ?? Response.json({ error: "Sin sesión" }, { status: 401 });
}

export function adminOnly(): Response {
  return Response.json({ error: "Solo ADMIN" }, { status: 403 });
}

export async function adminActor(): Promise<Actor | Response> {
  const actor = await signedInActor();
  return actor instanceof Response || actor.isAdmin ? actor : adminOnly();
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T | Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  return parsed.success
    ? parsed.data
    : Response.json({ error: "Petición inválida" }, { status: 400 });
}

/** Lo que devuelve el comando, sin caché; un rechazo del dominio es un 400 con su mensaje. */
export async function answerCommand(run: () => Promise<unknown>, status = 200): Promise<Response> {
  try {
    return Response.json(await run(), { status, headers: NO_STORE });
  } catch (error) {
    return Response.json({ error: rejectionMessage(error) }, { status: 400 });
  }
}
