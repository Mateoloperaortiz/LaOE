import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordHostScan } from "@/app/admin/ocasiones/[id]/scan";
import { t } from "@/shared/copy";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../../_lib/access";
import { fieldOccasion } from "../../_lib/field";

const input = z.object({
  occasionId: z.string().regex(/^[a-z0-9-]{1,64}$/),
  operatorId: z.string().min(1).max(64),
  token: z.string().min(1).max(160),
  queued: z.boolean(),
});
export async function POST(request: Request) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return mobileJson({ error: t("T-618") }, 400);
  const { occasionId, operatorId, token, queued } = parsed.data;
  const path = `/admin/ocasiones/${occasionId}/anfitrion`;
  const actor = await mobileActor(path);
  if (actor instanceof Response) return actor;
  if (actor.personId !== operatorId || !(await fieldOccasion(actor, occasionId)))
    return mobileJson({ error: t("T-412") }, 403);
  const result = await recordHostScan(actor, occasionId, token, queued ? "QUEUED" : "LIVE");
  if (result.ok) revalidatePath(path);
  return mobileJson(result);
}
