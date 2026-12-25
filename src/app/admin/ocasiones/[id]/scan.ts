import "server-only";
import { rejectionMessage } from "@/app/_lib/action";
import { actorContext } from "@/app/_lib/actor";
import { type Actor, readCarnet } from "@/modules/identity";
import { hostCheckInAs } from "@/modules/participation";
import { getPeopleByIds, personNameOf } from "@/modules/people";
import { t } from "@/shared/copy";

const CARNET_REJECTIONS = {
  MALFORMED: "T-618",
  BAD_SIGNATURE: "T-618",
  EXPIRED: "T-619",
  REVOKED: "T-1207",
} as const;

export async function recordHostScan(
  actor: Actor,
  id: string,
  token: string,
  scan?: "LIVE" | "QUEUED",
) {
  const carnet = await readCarnet(token);
  if (!carnet.ok) {
    return { ok: false, message: t(CARNET_REJECTIONS[carnet.reason]) };
  }
  const people = await getPeopleByIds([carnet.personId]);
  const personName = personNameOf(people, carnet.personId);
  try {
    await hostCheckInAs(await actorContext(actor), {
      occasionId: id,
      ...(scan ? { scan } : {}),
      personId: carnet.personId,
      personName,
      source: actor.isAdmin ? "ADMIN" : "HOST",
    });
  } catch (error) {
    return { ok: false, message: rejectionMessage(error) };
  }
  return { ok: true, message: t("T-602", { nombre: personName }) };
}
