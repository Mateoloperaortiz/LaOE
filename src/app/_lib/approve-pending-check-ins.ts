import "server-only";
import type { CommandActor } from "@/app/_lib/actor";
import { decideManyAs, listCheckIns } from "@/modules/participation";

/** «Aprobar todos»: los registros pendientes de una ocasión, en un solo lote. */
export async function approvePendingCheckInsAs(
  who: CommandActor,
  occasionId: string,
): Promise<void> {
  const pending = await listCheckIns(occasionId, ["PENDING"]);
  await decideManyAs(
    who,
    occasionId,
    pending.map((item) => item.id),
    "APPROVE",
  );
}
