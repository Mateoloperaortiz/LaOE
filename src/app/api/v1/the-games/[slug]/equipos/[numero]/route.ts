import { getTeamRoute } from "@/modules/competition";
import { answerShowcase, showcasePreflight } from "../../shared";

// El recorrido público de un equipo para DÍAS (ADR-097): sus paradas en las dos jornadas, con base,
// rival y resultado. Sin sesión ni datos personales, con la caché y el CORS de la vitrina (ADR-090).

export const dynamic = "force-dynamic";

const SLUG = /^[a-z0-9-]{2,40}$/;
const NUMBER = /^[1-9]\d?$/;

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/the-games/[slug]/equipos/[numero]">,
) {
  const { slug, numero } = await params;
  return answerShowcase(request, "GET /api/v1/the-games/[slug]/equipos/[numero]", () =>
    SLUG.test(slug) && NUMBER.test(numero) ? getTeamRoute(slug, Number(numero)) : null,
  );
}

export const OPTIONS = showcasePreflight;
