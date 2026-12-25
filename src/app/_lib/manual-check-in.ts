import { z } from "zod";
import type { CommandActor } from "@/app/_lib/actor";
import type { Actor } from "@/modules/identity";
import {
  ATTENDANCE_CHOICES,
  type AttendanceChoice,
  hostCheckInAs,
  type OccasionListRow,
} from "@/modules/participation";

/** Se registra a mano con la ocasión abierta; ADMIN, también ya cerrada. */
export function canRegisterByHand(
  actor: Pick<Actor, "isAdmin">,
  occasion: Pick<OccasionListRow, "status">,
): boolean {
  return occasion.status === "OPEN" || (actor.isAdmin && occasion.status === "CLOSED");
}

export const attendanceChoiceSchema = z.enum(ATTENDANCE_CHOICES);

/** Registra a mano a una persona, con quién da fe y las listas que firmó. */
export function registerByHandAs(
  who: CommandActor,
  { isAdmin }: Pick<Actor, "isAdmin">,
  {
    choice,
    ...checkIn
  }: { occasionId: string; personId: string; personName: string; choice: AttendanceChoice },
) {
  const lists =
    choice === "FULL"
      ? ({ attendanceExtent: "FULL", attendanceList: null } as const)
      : ({ attendanceExtent: "PARTIAL", attendanceList: choice } as const);
  return hostCheckInAs(who, { ...checkIn, source: isAdmin ? "ADMIN" : "HOST", ...lists });
}
