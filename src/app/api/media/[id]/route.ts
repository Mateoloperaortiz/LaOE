import { signedFileResponse } from "@/app/api/_lib/signed-file";
import { resolveMediaRedirect } from "@/modules/content";
import { getActor } from "@/modules/identity";
import { isGeneratedId } from "@/shared/lib/record-id";

// Entrega de medios (ADR-022): valida estado y visibilidad y redirige a una URL prefirmada del bucket.
// Ningún byte atraviesa la app; la caché del 302 es menor que la vigencia de la firma.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: RouteContext<"/api/media/[id]">) {
  const { id } = await params;
  if (!isGeneratedId(id)) {
    return new Response("No existe", { status: 404 });
  }
  const raw = new URL(request.url).searchParams.get("w");
  const width = raw && /^\d{2,4}$/.test(raw) ? Number.parseInt(raw, 10) : null;
  const actor = await getActor();
  const result = await resolveMediaRedirect(id, width, { authenticated: actor !== null });
  return signedFileResponse(result, "Solo con sesión");
}
