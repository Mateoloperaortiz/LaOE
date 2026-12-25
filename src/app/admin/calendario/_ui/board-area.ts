import { APPOINTMENT_KINDS, type BoardCalendarArea } from "@/modules/people";
import { tLabels, tList } from "@/shared/copy";

export function areaLabel(area: BoardCalendarArea): string {
  const seats = tLabels("T-444", APPOINTMENT_KINDS);
  return (area === "BOARD" ? tList("T-5121")[0] : seats[area]) ?? area;
}
