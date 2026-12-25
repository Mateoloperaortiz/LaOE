import type { CheckInRow, OccasionListRow } from "@/modules/participation";
import { t, tList } from "@/shared/copy";
import { ReasonField } from "../../../_kit/fields";
import { PanelForm } from "../../../_kit/PanelForm";
import { cancelAction, decideAction } from "../actions";
import { decisionFields } from "./DecideCheckIn";

export function CancelOccasionPanel({ occasion }: { occasion: OccasionListRow }) {
  return (
    <PanelForm
      title={tList("T-589")[2]}
      closeHref={`/admin/ocasiones/${occasion.id}`}
      action={cancelAction}
      submit={t("T-590")}
      warm
      hidden={{ occasionId: occasion.id }}
    >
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
      hidden={decisionFields(checkIn, "CANCEL")}
      submit={cancel}
      warm
    >
      <p className="font-semibold">{name}</p>
      <ReasonField label={t("T-434")} help={t("T-609")} />
    </PanelForm>
  );
}
