import { APPOINTMENT_KINDS } from "@/modules/people";
import { t, tLabels } from "@/shared/copy";

/** El rechazo a quien no ejerce el cargo que decide un aval. */
export const onlyDecidedBy = (seat: (typeof APPOINTMENT_KINDS)[number]): string =>
  t("T-5088", { cargo: tLabels("T-444", APPOINTMENT_KINDS)[seat] });
