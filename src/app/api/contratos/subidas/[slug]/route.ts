import { committeeUploader } from "@/app/api/_lib/committee-uploader";
import { NO_STORE } from "@/app/api/_lib/json-route";
import { contractUploadSchema, prepareContractUpload } from "@/modules/finance";
import { t } from "@/shared/copy";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/contratos/subidas/[slug]">,
) {
  const uploader = await committeeUploader((await params).slug, "FINANCE");
  if (uploader instanceof Response) return uploader;
  const { personId, committeeId } = uploader;
  const input = contractUploadSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: t("T-5174") }, { status: 400 });
  const upload = await prepareContractUpload(personId, { committeeId }, input.data);
  return Response.json(upload, { headers: NO_STORE });
}
