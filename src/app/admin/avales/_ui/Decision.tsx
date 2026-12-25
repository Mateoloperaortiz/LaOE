import { type BoardSeat, boardSeatLabel } from "@/modules/people";
import { t, tList } from "@/shared/copy";
import { Button } from "@/shared/ui/Button";
import { Field, TextArea } from "@/shared/ui/Field";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { decideApprovalAction } from "../actions";
import type { ApprovalKind } from "./kinds";

/** Aprobar o rechazar con motivo; a quien no le toca, le dice qué cargo lo decide. */
export function Decision({
  kind,
  id,
  canDecide,
  seat,
}: {
  kind: ApprovalKind;
  id: string;
  canDecide: boolean;
  seat: BoardSeat;
}) {
  const [approve, reject, note] = tList("T-5086");
  if (!canDecide) return <DecidedBy seat={seat} />;
  return (
    <form action={decideApprovalAction} className="admin-approval-form">
      <h3>{t("T-5501")}</h3>
      <HiddenFields values={{ avalId: id, tipo: kind }} />
      <Field id="aval-motivo" label={note} help={t("T-5506")}>
        <TextArea id="aval-motivo" name="note" maxLength={500} rows={2} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="APPROVED" area="operacion">
          {kind === "CONTRACT" ? tList("T-5171")[5] : approve}
        </Button>
        <Button
          type="submit"
          name="decision"
          value="REJECTED"
          variant="secundaria"
          area="operacion"
        >
          {reject}
        </Button>
      </div>
    </form>
  );
}

export function DecidedBy({ seat }: { seat: BoardSeat }) {
  return (
    <p className="text-sm text-tinta-secundaria">
      {tList("T-5086")[3].replace("{cargo}", boardSeatLabel(seat))}
    </p>
  );
}
