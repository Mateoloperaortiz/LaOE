import { namedScreen, redirectFromDownload } from "@/app/_lib/download";
import { NO_STORE } from "@/app/api/_lib/json-route";
import { signedFileResponse } from "@/app/api/_lib/signed-file";
import { getActor } from "@/modules/identity";
import { resolveEvidenceRedirect } from "@/modules/participation";
import { isGeneratedId } from "@/shared/lib/record-id";

// Entrega de evidencias (ADR-067): solo el autor o un ADMIN, solo en READY, con un 302 prefirmado
// corto. Sin sesión, al ingreso, y de ahí a la pantalla del admin que la enlaza (ADR-113).

export const dynamic = "force-dynamic";

// Las dos pantallas que enlazan una evidencia: la bandeja de revisión, con su búsqueda, y el detalle
// de un reto. Sin `..`, sin `%` en la ruta, sin fragmento y sin otro origen.
const REVIEW_SCREEN =
  /^\/admin\/gamificacion\/(revision|retos\/[a-z0-9]{10,40})(\?[A-Za-z0-9\-._~*=&%+]*)?$/;

export async function GET(request: Request, { params }: RouteContext<"/api/retos/evidencia/[id]">) {
  const { id } = await params;
  if (!isGeneratedId(id)) {
    return new Response("No existe", { status: 404 });
  }
  const actor = await getActor();
  if (!actor) {
    return redirectFromDownload(
      "SIGN_IN",
      namedScreen(new URL(request.url).searchParams, REVIEW_SCREEN, "/admin/gamificacion/revision"),
    );
  }
  if (actor.access !== "MEMBER") {
    return new Response(null, { status: 403, headers: NO_STORE });
  }
  const result = await resolveEvidenceRedirect(id, {
    personId: actor.personId,
    isAdmin: actor.isAdmin,
  });
  return signedFileResponse(result, "Solo el autor");
}
