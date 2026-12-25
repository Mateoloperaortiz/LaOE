import type { listOpenCalls } from "@/modules/crm";
import { t, tList } from "@/shared/copy";
import { formatDate } from "@/shared/lib/dates";

export type OpenCallView = Awaited<ReturnType<typeof listOpenCalls>>[number];

/** Lo que hay que saber antes de apuntarse: el cupo con el cierre y cómo se entra. */
export function callTerms(call: Pick<OpenCallView, "capacity" | "closesAt" | "selection">) {
  const fecha = formatDate(call.closesAt);
  const [firstCome, manual] = tList("T-905");
  return {
    places:
      call.capacity !== null ? t("T-897", { cupo: call.capacity, fecha }) : t("T-898", { fecha }),
    selection: call.selection === "FIRST_COME" ? firstCome : manual,
  };
}

/** Lo que se le dice a quien se acaba de apuntar, según cómo quedó. */
export function entryMessage(status: string, grupo: string): string | null {
  if (status === "ACCEPTED") return t("T-148", { grupo });
  if (status === "WAITLISTED") return t("T-147");
  return status === "APPLIED" ? t("T-901", { grupo }) : null;
}
