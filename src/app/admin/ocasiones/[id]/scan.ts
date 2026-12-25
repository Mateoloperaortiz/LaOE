import "server-only";
import { actorContext } from "@/app/_lib/actor";
import { type Actor, readCarnet } from "@/modules/identity";
import { hostCheckInAs } from "@/modules/participation";
import { getPeopleByIds } from "@/modules/people";
import { t } from "@/shared/copy";
import { DomainError } from "@/shared/lib/errors";

export async function recordHostScan(
  actor: Actor,
  id: string,
  token: string,
  scan?: "LIVE" | "QUEUED",
) {
  const carnet = await readCarnet(token);
  if (!carnet.ok) {
    return {
      ok: false,
      message:
        carnet.reason === "REVOKED"
          ? t("T-1207")
          : carnet.reason === "EXPIRED"
            ? t("T-619")
            : t("T-618"),
    };
  }
  const people = await getPeopleByIds([carnet.personId]);
  const personName = people.get(carnet.personId)?.fullName?.trim() ?? "";
  try {
    await hostCheckInAs(await actorContext(actor), {
      occasionId: id,
      ...(scan ? { scan } : {}),
      personId: carnet.personId,
      personName,
      source: actor.isAdmin ? "ADMIN" : "HOST",
    });
  } catch (error) {
    if (error instanceof DomainError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
  return { ok: true, message: t("T-602", { nombre: personName }) };
}
