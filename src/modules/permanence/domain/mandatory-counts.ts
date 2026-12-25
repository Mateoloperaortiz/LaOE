import { attendedRequired, requiredTotal } from "@/modules/participation";
import type { MandatoryView } from "./permanence-types";

/** La cuenta es la de `participation` (ADR-129), sobre lo que `permanence` calculó o guardó. */
export function mandatoryCounts(mandatory: MandatoryView): { attended: number; total: number } {
  const requirement = {
    requiredOrdinary: mandatory.required.ordinary,
    requiresBoardElection: mandatory.required.boardElection,
    requiresRunoff: mandatory.required.runoff,
    requiredRunoffs: mandatory.required.runoffCount,
  };
  return {
    attended: attendedRequired(requirement, {
      ordinaryAttended: mandatory.attended.ordinary,
      boardElectionAttended: mandatory.attended.boardElection,
      runoffAttended: mandatory.attended.runoff,
      runoffAttendedCount: mandatory.attended.runoffCount,
    }),
    total: requiredTotal(requirement),
  };
}
