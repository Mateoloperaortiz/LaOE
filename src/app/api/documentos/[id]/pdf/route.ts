import { namedScreen, redirectFromDownload } from "@/app/_lib/download";
import { NO_STORE } from "@/app/api/_lib/json-route";
import { signedFileResponse } from "@/app/api/_lib/signed-file";
import { resolveDocumentRedirect } from "@/modules/content";
import { getActor } from "@/modules/identity";
import { isGeneratedId } from "@/shared/lib/record-id";

// "Abrir el PDF original" (ADR-034): navegación de primer nivel que redirige a una URL prefirmada
// de 10 minutos del bucket privado; la CSP no la bloquea y ningún byte atraviesa la app.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: RouteContext<"/api/documentos/[id]/pdf">) {
  const { id } = await params;
  if (!isGeneratedId(id)) {
    return new Response("No existe", { status: 404 });
  }
  const url = new URL(request.url);
  const actor = await getActor();
  if (!actor) {
    // Sale del lector de Mi OE y del lector del admin de ese documento: vale el que nombre el
    // enlace y, si no nombra ninguno de los dos, el de Mi OE (ADR-113).
    const readers = new RegExp(`^/(app/normativa|admin/documentos)/${id}$`);
    return redirectFromDownload(
      "SIGN_IN",
      namedScreen(url.searchParams, readers, `/app/normativa/${id}`),
    );
  }
  if (actor.access !== "MEMBER") {
    return new Response(null, { status: 403, headers: NO_STORE });
  }
  const result = await resolveDocumentRedirect(id, {
    authenticated: true,
    isAdmin: actor.isAdmin,
  });
  return signedFileResponse(result, "Solo con sesión");
}
