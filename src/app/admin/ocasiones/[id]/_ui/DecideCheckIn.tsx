import { RecordForm } from "@/app/admin/_kit/RecordForm";
import type { CheckInRow } from "@/modules/participation";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { tList } from "@/shared/copy";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { decideAction } from "../actions";

/** Los campos de una decisión; `seen` es el estado que se estaba viendo al decidir. */
export function DecisionFields({
  checkIn,
  decision,
}: {
  checkIn: CheckInRow;
  decision: "APPROVE" | "REJECT" | "CANCEL";
}) {
  return (
    <>
      <HiddenFields
        values={{
          occasionId: checkIn.occasionId,
          checkInId: checkIn.id,
          decision,
          seen: checkIn.status,
        }}
      />
    </>
  );
}

/** El botón que aprueba o rechaza un registro. */
export function DecideCheckIn({
  checkIn,
  decision,
  className,
  back,
}: {
  checkIn: CheckInRow;
  decision: "APPROVE" | "REJECT";
  className: string;
  /** A dónde vuelve; sin él, a la consola. */
  back?: "anfitrion";
}) {
  const [approve, reject] = tList("T-592");
  return (
    <RecordForm action={decideAction}>
      <DecisionFields checkIn={checkIn} decision={decision} />
      {back ? <input type="hidden" name="back" value={back} /> : null}
      <AdminSubmitButton type="submit" className={className}>
        {decision === "APPROVE" ? approve : reject}
      </AdminSubmitButton>
    </RecordForm>
  );
}
