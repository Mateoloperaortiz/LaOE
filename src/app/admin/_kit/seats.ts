import type { AdminAreaRoles } from "@/app/_authz/admin-area";
import type { BoardSeat } from "@/modules/people";

type Seats = Pick<AdminAreaRoles, "boardSeats">;

/** Si el actor decide por alguno de esos cargos, como titular o supliendo (ADR-193). */
export function decidesAs(roles: Seats, ...seats: BoardSeat[]): boolean {
  return roles.boardSeats.some((item) => seats.includes(item.seat));
}

/** Si el actor es la Presidencia por nombramiento propio. */
export function holdsPresidency(roles: Seats): boolean {
  return roles.boardSeats.some((item) => item.seat === "PRESIDENT" && item.as === "HOLDER");
}
