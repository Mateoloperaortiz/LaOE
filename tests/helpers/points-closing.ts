import type { PersonActor } from "@/db/tx";
import { closeTermPointsAs as closePoints } from "@/modules/participation";
import { assertNothingInPlay } from "@/modules/predictions";

/** El cierre de puntos como lo llama `/admin/cierre`: también mira los pronósticos en juego. */
export function closeTermPointsAs(actor: PersonActor, termId: string): Promise<{ id: string }> {
  return closePoints(actor, termId, assertNothingInPlay);
}
