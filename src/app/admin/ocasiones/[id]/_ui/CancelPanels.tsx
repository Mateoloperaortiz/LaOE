import type { CheckInRow, OccasionListRow } from "@/modules/participation";
import { t, tList } from "@/shared/copy";
import { ReasonField } from "../../../_kit/fields";
import { PanelForm } from "../../../_kit/PanelForm";
import { cancelAction, decideAction } from "../actions";
import { DecisionFields } from "./DecideCheckIn";

export function CancelOccasionPanel({ occasion }: { occasion: OccasionListRow }) {
  return (
    <PanelForm
      title={tList("T-589")[2]}
      closeHref={`/admin/ocasiones/${occasion.id}`}
      action={cancelAction}
      submit={t("T-590")}
      warm
    >
      <input type="hidden" name="occasionId" value={occasion.id} />
      <p>{t("T-161", { actividad: occasion.title, n: occasion.approvedCount })}</p>
      <ReasonField label={t("T-434")} />
    </PanelForm>
  );
}

export function CancelCheckInPanel({
  checkIn,
  name,
}: {
  checkIn: CheckInRow;
  name: string | undefined;
}) {
  const cancel = tList("T-592")[2];
  return (
    <PanelForm
      title={cancel}
      closeHref={`/admin/ocasiones/${checkIn.occasionId}`}
      action={decideAction}
      submit={cancel}
      warm
    >
      <DecisionFields checkIn={checkIn} decision="CANCEL" />
      <p className="font-semibold">{name}</p>
      <ReasonField label={t("T-434")} help={t("T-609")} />
    </PanelForm>
  );
}
