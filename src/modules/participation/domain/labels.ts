import { t, tLabels, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import {
  ATTENDANCE_EXTENTS,
  ATTENDANCE_LISTS,
  type AttendanceChoice,
  canRequestExcuse,
} from "./check-in-pure";
import type { CheckInRow } from "./check-in-reads";
import { ASSEMBLY_KINDS, OCCASION_CATEGORIES, type OCCASION_KINDS } from "./occasion-pure";
import type { OccasionRow } from "./occasion-reads";

export const assemblyLabels = tLabels("T-565", ASSEMBLY_KINDS);
const shortCategoryLabels = tLabels("T-521", OCCASION_CATEGORIES);
const shortKindLabels = tList("T-522");

/** Cuándo se cerró, o cuándo y por qué se canceló; `null` si sigue en pie. */
export function occasionEnding(
  row: Pick<OccasionRow, "status" | "closedAt" | "updatedAt" | "cancelReason">,
): string | null {
  if (row.status === "CLOSED" && row.closedAt) {
    return t("T-612", { fecha: formatDateTime(row.closedAt) });
  }
  if (row.status === "CANCELLED") {
    return t("T-613", {
      fecha: formatDateTime(row.updatedAt),
      motivo: row.cancelReason ?? "—",
    });
  }
  return null;
}

/**
 * El tipo de una ocasión en la Operación y su CSV: asamblea con su tipo, actividad por su categoría.
 * La agenda del miembro no dice el tipo de asamblea (`agendaItems`).
 */
export function occasionKindLabel(row: {
  kind: (typeof OCCASION_KINDS)[number];
  assemblyKind: (typeof ASSEMBLY_KINDS)[number] | null;
  category: (typeof OCCASION_CATEGORIES)[number];
}): string {
  if (row.kind === "ASSEMBLY") {
    const kind = row.assemblyKind ? (assemblyLabels[row.assemblyKind] ?? "") : "";
    return `${shortKindLabels[1]}${kind ? ` · ${kind}` : ""}`;
  }
  if (row.kind === "EDITION_SESSION") {
    return shortKindLabels[2];
  }
  return shortCategoryLabels[row.category] ?? "";
}

/** Lo que vale una ocasión: sus puntos o que no da. */
export function occasionPointsText({ points }: { points: number }): string {
  return points > 0 ? t("T-529", { n: points }) : t("T-530");
}

type AttendanceCellFact = Pick<CheckInRow, "status" | "attendanceExtent" | "attendanceList">;

/** La cobertura conserva la parte asistida incluso después de aceptar una excusa. */
export function attendanceCell(row: AttendanceCellFact): string {
  if (row.attendanceExtent === null) return t("T-3580");
  const extent = tLabels("T-3578", ATTENDANCE_EXTENTS)[row.attendanceExtent];
  const list = row.attendanceList ? tLabels("T-3579", ATTENDANCE_LISTS)[row.attendanceList] : null;
  return list ? `${extent} · ${list}` : extent;
}

/** Lo que se elige al registrar a mano en una asamblea: firmó todas las listas o solo una. */
export function attendanceChoices(): { value: AttendanceChoice; label: string }[] {
  const lists = tLabels("T-3579", ATTENDANCE_LISTS);
  return [
    { value: "FULL", label: tLabels("T-3578", ATTENDANCE_EXTENTS).FULL },
    ...ATTENDANCE_LISTS.map((list) => ({
      value: list,
      label: t("T-3586", { lista: lists[list] }),
    })),
  ];
}

const EXCUSE_DISPLAY_STATES = [
  "NOT_REQUIRED",
  "NOT_SUBMITTED",
  "PENDING",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
] as const;
type ExcuseRequestState = "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";

/** Solo recibe el estado del trámite: nunca su causal ni el texto de la persona. */
export function excuseCell(
  row: AttendanceCellFact,
  requestState?: ExcuseRequestState | null,
): string {
  const state =
    row.status === "EXCUSED"
      ? "APPROVED"
      : (requestState ?? (canRequestExcuse(row) ? "NOT_SUBMITTED" : "NOT_REQUIRED"));
  return tLabels("T-3582", EXCUSE_DISPLAY_STATES)[state];
}
