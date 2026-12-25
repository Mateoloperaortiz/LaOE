import { contractUploadSchema, prepareContractUpload } from "@/modules/finance";
import { getActor } from "@/modules/identity";
import { reviewId } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/contratos/ediciones/[editionId]/subidas">,
) {
  const actor = await getActor();
  const headers = { "Cache-Control": "private, no-store" };
  if (!actor) return new Response(null, { status: 401, headers });
  const { editionId } = await params;
  if (!reviewId.safeParse(editionId).success) return new Response(null, { status: 404, headers });
  const parsed = contractUploadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: t("T-5973") }, { status: 400, headers });
  try {
    // La firma de subida comprueba la dirección Financiera de esta edición.
    const upload = await prepareContractUpload(actor.personId, { editionId }, parsed.data);
    return Response.json(upload, { headers });
  } catch (error) {
    if (error instanceof DomainError) return new Response(null, { status: 403, headers });
    throw error;
  }
}
