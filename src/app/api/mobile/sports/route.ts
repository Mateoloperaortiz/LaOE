import { actorContext } from "@/app/_lib/actor";
import {
  changeSportMatchAs,
  getSportMatch,
  listSportMatches,
  SportMatchError,
  sportMatchCommand,
} from "@/modules/participation";
import { t } from "@/shared/copy";
import { mobileActor, mobileJson, mobileWriteAllowed } from "../_lib/access";

export async function GET(request: Request) {
  const actor = await mobileActor("/app/deportes");
  if (actor instanceof Response) return actor;
  const id = new URL(request.url).searchParams.get("id");
  if (id === null) return mobileJson({ matches: await listSportMatches(actor.personId) });
  const match = await getSportMatch(id, actor.personId);
  return match ? mobileJson({ match }) : mobileJson({ error: t("T-032") }, 404);
}

export async function POST(request: Request) {
  if (!mobileWriteAllowed(request)) return mobileJson({ error: t("T-412") }, 403);
  const actor = await mobileActor("/app/deportes");
  if (actor instanceof Response) return actor;
  const input = sportMatchCommand.safeParse(await request.json().catch(() => null));
  if (!input.success) return mobileJson({ error: t("T-4357") }, 400);
  try {
    return mobileJson({ match: await changeSportMatchAs(await actorContext(actor), input.data) });
  } catch (error) {
    if (error instanceof SportMatchError) return mobileJson({ error: error.message }, error.status);
    throw error;
  }
}
