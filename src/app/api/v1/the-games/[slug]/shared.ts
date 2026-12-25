import { getEnv } from "@/env";
import { corsHeaders } from "@/shared/lib/cors";
import { logUnavailable } from "../unavailable";

// Las cabeceras de las dos lecturas públicas de The Games para DÍAS, la vitrina y el recorrido de
// un equipo: el CORS de solo lectura (ADR-090) y la caché de cada respuesta. Son contrato de la API
// pública v1: las fija `tests/unit/the-games-public-headers.test.ts`.

const SLUG = /^[a-z0-9-]{2,40}$/;
export const isCompetitionSlug = (value: string) => SLUG.test(value);

/** La caché de cada respuesta: lo que existe se guarda 5 segundos, un 404 se guarda 30, un error no
 *  se guarda y la verificación previa vale un día. */
const CACHE = {
  found: "public, max-age=5, s-maxage=5, stale-while-revalidate=30",
  notFound: "public, max-age=30, s-maxage=30",
  unavailable: "no-store",
  preflight: "public, max-age=86400",
} as const;

function showcaseHeaders(request: Request, response: keyof typeof CACHE): Record<string, string> {
  return {
    ...corsHeaders(getEnv().PUBLIC_API_ORIGINS, request.headers.get("origin")),
    "cache-control": CACHE[response],
  };
}

/** Una lectura pública: lo que encuentre, 404 si no hay nada y 503, con su registro, si falla. */
export async function answerShowcase(
  request: Request,
  route: string,
  read: () => Promise<unknown> | null,
): Promise<Response> {
  try {
    const found = await read();
    return found
      ? Response.json(found, { headers: showcaseHeaders(request, "found") })
      : Response.json(
          { error: "no existe" },
          { status: 404, headers: showcaseHeaders(request, "notFound") },
        );
  } catch (error) {
    logUnavailable(route, error);
    return Response.json(
      { error: "no disponible" },
      { status: 503, headers: showcaseHeaders(request, "unavailable") },
    );
  }
}

export function showcasePreflight(request: Request): Response {
  return new Response(null, { status: 204, headers: showcaseHeaders(request, "preflight") });
}
