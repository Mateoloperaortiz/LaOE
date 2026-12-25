import type { Actor } from "@/modules/identity";
import type { OccasionListRow } from "@/modules/participation";

/** Se registra a mano con la ocasión abierta; ADMIN, también ya cerrada. */
export function canRegisterByHand(
  actor: Pick<Actor, "isAdmin">,
  occasion: Pick<OccasionListRow, "status">,
): boolean {
  return occasion.status === "OPEN" || (actor.isAdmin && occasion.status === "CLOSED");
}
