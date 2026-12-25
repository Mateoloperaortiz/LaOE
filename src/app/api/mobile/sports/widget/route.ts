import { resolveSportWidgetMember, sportWidgetToken } from "@/modules/identity";
import { listSportWidgetFixtures } from "@/modules/participation";
import { hasLiveConsent } from "@/modules/people";
import { t } from "@/shared/copy";
import { mobileJson, mobileWriter } from "../../_lib/access";

export async function POST(request: Request) {
  const actor = await mobileWriter(request, "/app/deportes");
  if (actor instanceof Response) return actor;
  return mobileJson({ token: sportWidgetToken(actor.sessionId) });
}

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization");
  const personId =
    authorization?.startsWith("Bearer ") &&
    (await resolveSportWidgetMember(authorization.slice(7)));
  if (!personId) return mobileJson({ error: t("T-051") }, 401);
  if (!(await hasLiveConsent(personId, "MEMBERSHIP")))
    return mobileJson({ error: t("T-412") }, 403);
  return mobileJson({ fixtures: await listSportWidgetFixtures(personId) });
}
