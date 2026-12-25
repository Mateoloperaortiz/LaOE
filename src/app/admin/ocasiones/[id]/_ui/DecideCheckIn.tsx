import { RecordButton } from "@/app/admin/_kit/RecordForm";
import type { CheckInDecision, CheckInRow } from "@/modules/participation";
import { tList } from "@/shared/copy";
import { decideAction } from "../actions";

/** Los campos de una decisión; `seen` es el estado que se estaba viendo al decidir. */
export function decisionFields(checkIn: CheckInRow, decision: CheckInDecision) {
  return {
    occasionId: checkIn.occasionId,
    checkInId: checkIn.id,
    decision,
    seen: checkIn.status,
  };
}

/** El botón que aprueba o rechaza un registro. */
export function DecideCheckIn({
  checkIn,
  decision,
  className,
  back,
}: {
  checkIn: CheckInRow;
  decision: Exclude<CheckInDecision, "CANCEL">;
  className?: string;
  /** A dónde vuelve; sin él, a la consola. */
  back?: "anfitrion";
}) {
  const [approve, reject] = tList("T-592");
  return (
    <RecordButton
      action={decideAction}
      hidden={{ ...decisionFields(checkIn, decision), ...(back ? { back } : {}) }}
      className={className}
    >
      {decision === "APPROVE" ? approve : reject}
    </RecordButton>
  );
}
