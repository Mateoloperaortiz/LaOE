import type { CheckInRow } from "@/modules/participation";
import { AdminFormBody } from "@/shared/admin-kit/AdminFormBody";
import { AdminSubmitButton } from "@/shared/admin-kit/AdminSubmitButton";
import { tList } from "@/shared/copy";
import { ActionForm } from "@/shared/ui/ActionForm";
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
      <input type="hidden" name="occasionId" value={checkIn.occasionId} />
      <input type="hidden" name="checkInId" value={checkIn.id} />
      <input type="hidden" name="decision" value={decision} />
      <input type="hidden" name="seen" value={checkIn.status} />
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
    <ActionForm action={decideAction}>
      <AdminFormBody>
        <DecisionFields checkIn={checkIn} decision={decision} />
        {back ? <input type="hidden" name="back" value={back} /> : null}
        <AdminSubmitButton type="submit" className={className}>
          {decision === "APPROVE" ? approve : reject}
        </AdminSubmitButton>
      </AdminFormBody>
    </ActionForm>
  );
}
