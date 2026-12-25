import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import type { BoardSeat } from "@/modules/people";

/** Si el actor decide por alguno de esos cargos, como titular o supliendo (ADR-193). */
export function decidesAs(
  roles: Pick<AdminAreaRoles, "boardSeats">,
  ...seats: BoardSeat[]
): boolean {
  return roles.boardSeats.some((item) => seats.includes(item.seat));
}
