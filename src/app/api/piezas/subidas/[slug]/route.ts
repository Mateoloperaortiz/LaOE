import { committeeUploader } from "@/app/api/_lib/committee-uploader";
import { NO_STORE } from "@/app/api/_lib/json-route";
import { prepareCreativeUpload } from "@/modules/comms";
import { reviewUpload } from "@/shared/adapters/review-file";
import { t } from "@/shared/copy";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/piezas/subidas/[slug]">,
) {
  const uploader = await committeeUploader((await params).slug, "BOARD");
  if (uploader instanceof Response) return uploader;
  const parsed = reviewUpload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: t("T-5180") }, { status: 400 });
  const upload = await prepareCreativeUpload(uploader.personId, uploader.committeeId, parsed.data);
  return Response.json(upload, { headers: NO_STORE });
}
