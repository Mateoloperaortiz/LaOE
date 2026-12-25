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

/** Quién da fe del registro a mano y qué listas firmó la persona. */
function manualAttendance({ isAdmin }: Pick<Actor, "isAdmin">, choice: AttendanceChoice) {
  const source = isAdmin ? "ADMIN" : "HOST";
  return choice === "FULL"
    ? ({ source, attendanceExtent: "FULL", attendanceList: null } as const)
    : ({ source, attendanceExtent: "PARTIAL", attendanceList: choice } as const);
}

export function registerByHandAs(
  who: CommandActor,
  actor: Pick<Actor, "isAdmin">,
  {
    choice,
    ...checkIn
  }: { occasionId: string; personId: string; personName: string; choice: AttendanceChoice },
) {
  return hostCheckInAs(who, { ...checkIn, ...manualAttendance(actor, choice) });
}
