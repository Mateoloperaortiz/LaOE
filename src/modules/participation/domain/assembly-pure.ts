// Requisito de asambleas por persona y término (ADR-024, ADR-028, ADR-035): derivado del término
// salvo ajuste individual; el cumplimiento se calcula, nunca se persiste.

import { type AttendanceExtent, type CheckInStatus, isCompleteAttendance } from "./check-in-pure";
import type { AssemblyKind, OccasionStatus } from "./occasion-pure";

export interface AssemblyRequirementView {
  requiredOrdinary: number;
  requiresBoardElection: boolean;
  requiresRunoff: boolean;
  requiredRunoffs: number;
  /** Viene de un ajuste de ADMIN con motivo. */
  adjusted: boolean;
  reason: string | null;
}

/**
 * El requisito «del término», el de quien no tiene un ajuste: el único sitio que lo deriva de las
 * ocasiones (ADR-123). La elección de junta y cada vuelta adicional se exigen cuando existen en el
 * término, en cualquier semestre (Regl. art. 62 y 65; Est. art. 7.9); una cancelada no exige nada.
 */
export function termAssemblyRequirement(
  term: { requiredOrdinaryAssemblies: number },
  occasions: readonly { assemblyKind: AssemblyKind | null; status: OccasionStatus }[],
): AssemblyRequirementView {
  const held = (kind: AssemblyKind) =>
    occasions.filter((item) => item.assemblyKind === kind && item.status !== "CANCELLED").length;
  const runoffs = held("RUNOFF");
  return {
    requiredOrdinary: term.requiredOrdinaryAssemblies,
    requiresBoardElection: held("BOARD_ELECTION") > 0,
    requiresRunoff: runoffs > 0,
    requiredRunoffs: runoffs,
    adjusted: false,
    reason: null,
  };
}

export interface AttendedAssembly {
  assemblyKind: AssemblyKind;
  status: CheckInStatus;
  attendanceExtent?: AttendanceExtent | null;
}

export interface AssemblyCompliance {
  ordinaryAttended: number;
  boardElectionAttended: boolean;
  runoffAttended: boolean;
  /** Asistencias completas a vueltas distintas; no incluye excusas. */
  runoffAttendedCount: number;
  compliant: boolean;
  /** Qué falta, en el orden de T-546: ORDINARY, BOARD_ELECTION, RUNOFF. */
  missing: AssemblyKind[];
  /** Asistencias aprobadas de cualquier tipo: alimentan el criterio del 10 %. */
  attendedTotal: number;
}

export function assemblyCompliance(
  requirement: AssemblyRequirementView,
  attended: ReadonlyArray<AttendedAssembly>,
): AssemblyCompliance {
  const approved = attended.filter(isCompleteAttendance);
  const excused = attended.filter((item) => item.status === "EXCUSED");
  const countOf = (items: readonly AttendedAssembly[], kind: AssemblyKind) =>
    items.filter((item) => item.assemblyKind === kind).length;
  const ordinaryAttended = countOf(approved, "ORDINARY");
  const boardElectionAttended = countOf(approved, "BOARD_ELECTION") > 0;
  const runoffAttendedCount = countOf(approved, "RUNOFF");
  const runoffs = requiredRunoffs(requirement);
  const runoffAttended = runoffAttendedCount >= Math.max(1, runoffs);
  const missing: AssemblyKind[] = [];
  if (ordinaryAttended + countOf(excused, "ORDINARY") < requirement.requiredOrdinary) {
    missing.push("ORDINARY");
  }
  if (
    requirement.requiresBoardElection &&
    !boardElectionAttended &&
    countOf(excused, "BOARD_ELECTION") === 0
  ) {
    missing.push("BOARD_ELECTION");
  }
  if (runoffAttendedCount + countOf(excused, "RUNOFF") < runoffs) {
    missing.push("RUNOFF");
  }
  return {
    ordinaryAttended,
    boardElectionAttended,
    runoffAttended,
    runoffAttendedCount,
    compliant: missing.length === 0,
    missing,
    attendedTotal: approved.length,
  };
}

/** Lo mínimo que leen las dos cuentas de «{n} de {total}»: `permanence` las llama con su snapshot (ADR-129). */
type RequiredAssemblies = Pick<
  AssemblyRequirementView,
  "requiredOrdinary" | "requiresBoardElection" | "requiresRunoff"
> & {
  /** Una foto vieja no lo trae: conserva el requisito histórico de una sola vuelta (ADR-147). */
  requiredRunoffs?: number | undefined;
};
type AttendedAssemblies = Pick<
  AssemblyCompliance,
  "ordinaryAttended" | "boardElectionAttended" | "runoffAttended"
> & { runoffAttendedCount?: number | undefined };

function requiredRunoffs(requirement: RequiredAssemblies): number {
  return requirement.requiresRunoff ? (requirement.requiredRunoffs ?? 1) : 0;
}

/** Cuántas asambleas exige el requisito en total (ordinarias, elección y todas las vueltas). */
export function requiredTotal(requirement: RequiredAssemblies): number {
  return (
    requirement.requiredOrdinary +
    (requirement.requiresBoardElection ? 1 : 0) +
    requiredRunoffs(requirement)
  );
}

/**
 * Cuántas de las asambleas que exige el requisito lleva firmadas la persona: la `n` de «{n} de
 * {total}» (ADR-128). Una firmada de más, o una que el requisito no pide, no suma: nunca pasa del
 * total. Una excusa cumple el requisito (`assemblyCompliance`) pero no cuenta acá.
 */
export function attendedRequired(
  requirement: RequiredAssemblies,
  compliance: AttendedAssemblies,
): number {
  return (
    Math.min(compliance.ordinaryAttended, requirement.requiredOrdinary) +
    (requirement.requiresBoardElection && compliance.boardElectionAttended ? 1 : 0) +
    Math.min(
      compliance.runoffAttendedCount ?? Number(compliance.runoffAttended),
      requiredRunoffs(requirement),
    )
  );
}
