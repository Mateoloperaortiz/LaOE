import type { listOpenCalls } from "@/modules/crm";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";

export type OpenCallView = Awaited<ReturnType<typeof listOpenCalls>>[number];

/** Lo que hay que saber antes de apuntarse: el cupo con el cierre y cómo se entra. */
export function callTerms(call: Pick<OpenCallView, "capacity" | "closesAt" | "selection">) {
  const date = formatDate(call.closesAt);
  const [firstCome, manual] = tList("T-905");
  return {
    places:
      call.capacity !== null
        ? t("T-897", { cupo: call.capacity, fecha: date })
        : t("T-898", { fecha: date }),
    selection: call.selection === "FIRST_COME" ? firstCome : manual,
  };
}
