import { prepareCreativeUpload } from "@/modules/comms";
import { getActor } from "@/modules/identity";
import { reviewId, reviewUpload } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/piezas/subidas/edicion/[editionId]">,
) {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401 });
  const id = reviewId.safeParse((await params).editionId);
  if (!id.success) return new Response(null, { status: 404 });
  const parsed = reviewUpload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: t("T-5180") }, { status: 400 });
  try {
    const upload = await prepareCreativeUpload(actor.personId, { editionId: id.data }, parsed.data);
    return Response.json(upload, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof DomainError) return new Response(null, { status: 403 });
    throw error;
  }
}
