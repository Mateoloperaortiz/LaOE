import { t } from "@/shared/copy";
import { mobileActor, mobileJson } from "../../_lib/access";
import { fieldOccasion } from "../../_lib/field";
import { occasionLive } from "../../_lib/occasion-live";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("occasion") ?? "";
  const actor = await mobileActor("/admin/campo");
  if (actor instanceof Response) return actor;
  const occasion = await fieldOccasion(actor, id);
  return occasion
    ? mobileJson(await occasionLive(occasion))
    : mobileJson({ error: t("T-412") }, 403);
}
