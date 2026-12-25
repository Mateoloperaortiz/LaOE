import type { ResourceDefinition } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { type AssemblyOverviewRow, assemblyOverview } from "../domain/assemblies";
import { type CheckInExportRow, listCheckInsForExport } from "../domain/exports";
import {
  type Empty,
  exportTerm,
  filterLabels,
  occasionsSingular,
  readOnly,
  termFilter,
} from "./shared";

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
    vueltas_requeridas: row.requirement.requiredRunoffs,
    vueltas_firmadas: row.compliance.runoffAttendedCount,
    cumple: row.compliance.compliant ? "si" : "no",
    ajustado: row.requirement.adjusted ? "si" : "no",
  }),
};
