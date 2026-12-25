import { z } from "zod";
import type { CommandActor } from "@/app/_lib/actor";
import type { Actor } from "@/modules/identity";
import {
  ATTENDANCE_LISTS,
  decideManyAs,
  listCheckIns,
  type OccasionListRow,
} from "@/modules/participation";

/** Se registra a mano con la ocasión abierta; ADMIN, también ya cerrada. */
export function canRegisterByHand(
  actor: Pick<Actor, "isAdmin">,
  occasion: Pick<OccasionListRow, "status">,
): boolean {
  return occasion.status === "OPEN" || (actor.isAdmin && occasion.status === "CLOSED");
}

export const attendanceChoiceSchema = z.enum(["FULL", ...ATTENDANCE_LISTS]);

/** Quién da fe del registro a mano y qué listas firmó la persona. */
export function manualAttendance(
  { isAdmin }: Pick<Actor, "isAdmin">,
  choice: z.infer<typeof attendanceChoiceSchema>,
) {
  const source = isAdmin ? "ADMIN" : "HOST";
  return choice === "FULL"
    ? ({ source, attendanceExtent: "FULL", attendanceList: null } as const)
    : ({ source, attendanceExtent: "PARTIAL", attendanceList: choice } as const);
}

/** «Aprobar todos»: los registros pendientes de una ocasión, en un solo lote. */
export async function approvePendingAs(who: CommandActor, occasionId: string): Promise<void> {
  const pending = await listCheckIns(occasionId, ["PENDING"]);
  await decideManyAs(
    who,
    occasionId,
    pending.map((item) => item.id),
    "APPROVE",
  );
}
