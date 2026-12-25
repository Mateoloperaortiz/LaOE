import { getShowcase } from "@/modules/competition";
import { answerShowcase, showcasePreflight } from "./shared";

// La vitrina de The Games para DÍAS (ADR-090): lectura pública, sin sesión ni datos personales, con
// caché corta y CORS de origen fijo. Una competencia en DRAFT, o que no existe, responde 404.

export const dynamic = "force-dynamic";

const SLUG = /^[a-z0-9-]{2,40}$/;

export async function GET(request: Request, { params }: RouteContext<"/api/v1/the-games/[slug]">) {
  const { slug } = await params;
  return answerShowcase(request, "GET /api/v1/the-games/[slug]", () =>
    SLUG.test(slug) ? getShowcase(slug) : null,
  );
}

export const OPTIONS = showcasePreflight;
