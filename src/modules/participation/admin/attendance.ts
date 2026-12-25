import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tLabels, tList } from "@/shared/copy";
import { type AssemblyOverviewRow, assemblyOverview } from "../domain/assemblies";
import {
  ATTENDANCE_EXTENTS,
  ATTENDANCE_LISTS,
  type AttendanceExtent,
  type AttendanceList,
  type CheckInStatus,
  canRequestExcuse,
} from "../domain/check-in-pure";
import { type CheckInExportRow, listCheckInsForExport } from "../domain/exports";
import {
  type Empty,
  exportTerm,
  filterLabels,
  occasionsSingular,
  readOnly,
  termFilter,
} from "./shared";

type AttendanceCellFact = {
  status: CheckInStatus;
  attendanceExtent: AttendanceExtent | null;
  attendanceList: AttendanceList | null;
};

/** La cobertura conserva la parte asistida incluso después de aceptar una excusa. */
export function attendanceCell(row: AttendanceCellFact): string {
  if (row.attendanceExtent === null) return t("T-3580");
  const extent = tLabels("T-3578", ATTENDANCE_EXTENTS)[row.attendanceExtent];
  const list = row.attendanceList ? tLabels("T-3579", ATTENDANCE_LISTS)[row.attendanceList] : null;
  return list ? `${extent} · ${list}` : extent;
}

/** Lo que se elige al registrar a mano en una asamblea: firmó todas las listas o solo una. */
export function attendanceChoices(): { value: "FULL" | AttendanceList; label: string }[] {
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

const [checkInsPlural, checkInsSingular] = tList("T-662");

export const checkInsResource: ResourceDefinition<CheckInExportRow, Empty> = {
  key: "check-ins",
  names: { plural: checkInsPlural, singular: checkInsSingular },
  basePath: "/admin/ocasiones",
  columns: [{ key: "personName", label: tList("T-595")[0], render: (row) => row.personName }],
  filters: async () => [
    await termFilter(filterLabels[0]),
    { key: "occasionId", label: occasionsSingular, options: [] },
  ],
  list: (params) =>
    listCheckInsForExport({
      ...params,
      termId: params.filters.termId,
      occasionId: params.filters.occasionId,
    }),
  ...readOnly,
  personalData: true,
  exportRow: (row) => ({
    nombre: row.personName,
    correo: row.email,
    ocasion: row.occasionTitle,
    fecha: row.at.toISOString(),
    fuente: row.source,
    estado: row.status,
    asistencia: row.attendanceExtent,
    lista: row.attendanceList,
    excusa_aceptada: row.status === "EXCUSED" ? 1 : 0,
    motivo: row.reason,
  }),
};

const [assembliesPlural, assembliesSingular] = tList("T-665");

type AssemblyExportRow = AssemblyOverviewRow & { id: string };

export const assembliesResource: ResourceDefinition<AssemblyExportRow, Empty> = {
  key: "asambleas",
  names: { plural: assembliesPlural, singular: assembliesSingular },
  basePath: "/admin/asambleas",
  columns: [{ key: "name", label: tList("T-638")[0], render: (row) => row.name }],
  filters: async () => [await termFilter(filterLabels[0])],
  list: async (params) => {
    const { term } = await exportTerm(params.filters.termId);
    if (!term) {
      return { rows: [], total: 0 };
    }
    const rows = (await assemblyOverview(term)).map((row) => ({ ...row, id: row.personId }));
    return { rows, total: rows.length };
  },
  ...readOnly,
  personalData: true,
  exportRow: (row) => ({
    nombre: row.anonymized ? t("T-223") : row.name,
    ordinarias_requeridas: row.requirement.requiredOrdinary,
    ordinarias_firmadas: row.compliance.ordinaryAttended,
    eleccion_requerida: row.requirement.requiresBoardElection ? "si" : "no",
    eleccion_firmada: row.compliance.boardElectionAttended ? "si" : "no",
    vueltas_requeridas: row.requirement.requiredRunoffs ?? Number(row.requirement.requiresRunoff),
    vueltas_firmadas: row.compliance.runoffAttendedCount ?? Number(row.compliance.runoffAttended),
    cumple: row.compliance.compliant ? "si" : "no",
    ajustado: row.requirement.adjusted ? "si" : "no",
  }),
};
