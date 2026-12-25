import type { MembershipStatus } from "@/modules/people";
import { type OccasionStatus, windowState } from "./occasion-pure";

// Estados del check-in (ADR-035): reaprobar un rechazo es válido porque nunca tuvo crédito; anular
// un aprobado revierte su crédito y es terminal. EXCUSED es la falta con excusa válida aceptada
// (ADR-060): sin crédito, terminal, y no cuenta como falta.

export const CHECK_IN_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
  "EXCUSED",
] as const;
export const CHECK_IN_SOURCES = ["SELF_QR", "HOST", "ADMIN", "IMPORT"] as const;
export const CHECK_IN_DECISIONS = ["APPROVE", "REJECT", "CANCEL"] as const;
export const ATTENDANCE_EXTENTS = ["FULL", "PARTIAL"] as const;
export const ATTENDANCE_LISTS = ["FIRST", "SECOND"] as const;
/** Lo que se elige al registrar a mano: firmó todas las listas o solo una. */
export const ATTENDANCE_CHOICES = ["FULL", ...ATTENDANCE_LISTS] as const;

export type CheckInStatus = (typeof CHECK_IN_STATUSES)[number];
export type CheckInSource = (typeof CHECK_IN_SOURCES)[number];
export type CheckInDecision = (typeof CHECK_IN_DECISIONS)[number];
export type AttendanceExtent = (typeof ATTENDANCE_EXTENTS)[number];
export type AttendanceList = (typeof ATTENDANCE_LISTS)[number];
export type AttendanceChoice = (typeof ATTENDANCE_CHOICES)[number];

/** Lo que reciben los ganchos del premio y del reto presencial: ahí una excusa es un rechazo. */
export type CheckInHookOutcome = Exclude<CheckInStatus, "EXCUSED">;

type AttendanceFact = {
  status: CheckInStatus;
  attendanceExtent?: AttendanceExtent | null;
};

/** La aprobación valida el registro; solo la presencia completa acredita la asistencia. */
export function isCompleteAttendance(fact: AttendanceFact): boolean {
  return (
    fact.status === "APPROVED" &&
    (fact.attendanceExtent === undefined || fact.attendanceExtent === "FULL")
  );
}

/** La excusa justifica lo que faltó: una parcial sigue siendo excusable aunque esté aprobada. */
export function canRequestExcuse(existing: AttendanceFact | null | undefined): boolean {
  return !existing || (existing.status !== "EXCUSED" && !isCompleteAttendance(existing));
}

/** Asistió a una sola toma y todavía puede excusar la que le faltó. */
export function canExcuseMissedList(existing: AttendanceFact | null): boolean {
  return existing?.attendanceExtent === "PARTIAL" && canRequestExcuse(existing);
}

const TRANSITIONS: Record<CheckInStatus, readonly CheckInStatus[]> = {
  PENDING: ["APPROVED", "REJECTED", "EXCUSED"],
  APPROVED: ["CANCELLED"],
  REJECTED: ["APPROVED", "EXCUSED"],
  CANCELLED: ["EXCUSED"],
  EXCUSED: [],
};

export function canTransitionCheckIn(
  from: CheckInStatus,
  to: CheckInStatus,
  attendanceExtent?: AttendanceExtent | null,
): boolean {
  if (from === "APPROVED" && to === "EXCUSED" && attendanceExtent === "PARTIAL") return true;
  return TRANSITIONS[from].includes(to);
}

/**
 * Cancelar la ocasión anula sus asistencias vivas. `PENDING → CANCELLED` vale solo por ese camino
 * (ADR-119): a una decisión, la tabla de arriba se lo niega.
 */
export function canCancelWithOccasion(from: CheckInStatus): boolean {
  return from === "PENDING" || from === "APPROVED";
}

const DECIDED = { APPROVE: "APPROVED", REJECT: "REJECTED", CANCEL: "CANCELLED" } as const;

export function statusForDecision(decision: CheckInDecision): CheckInStatus {
  return DECIDED[decision];
}

/** El estado con el que nace un check-in: el organizador da fe (anfitrión y admin); el propio respeta la aprobación. */
export function initialStatus(source: CheckInSource, approval: "AUTO" | "MANUAL"): CheckInStatus {
  return source === "SELF_QR" && approval === "MANUAL" ? "PENDING" : "APPROVED";
}

export type CheckInOutcome = "APPROVED_WITH_POINTS" | "APPROVED" | "PENDING";

export function outcomeFor(status: CheckInStatus, points: number): CheckInOutcome {
  if (status === "PENDING") {
    return "PENDING";
  }
  return points > 0 ? "APPROVED_WITH_POINTS" : "APPROVED";
}

// Registro propio (ADR-120): el orden de rechazos vive acá y en ningún otro lado. Lo usan
// `checkInSelf` y la pantalla de `/a/[publicId]`; el código rotativo y el booster son del comando.

/** Lo que el check-in mira de la membresía de una persona. */
export interface MembershipRef {
  status: MembershipStatus;
  firstTermId: string;
}

/** Quien participa, como `canParticipate` de people, que un archivo puro no puede importar. */
export const ELIGIBLE_STATUSES: readonly MembershipRef["status"][] = ["ACTIVE", "HONORARY"];

export type SelfCheckInEligibilityDenial =
  | "DRAFT"
  | "CANCELLED"
  | "CLOSED"
  | "TERM_CLOSED"
  | "NOT_OPEN_YET"
  | "WINDOW_CLOSED"
  | "NOT_ELIGIBLE"
  | "NEW_MEMBERS_ONLY";

export interface SelfCheckInFacts {
  occasion: {
    status: OccasionStatus;
    termId: string;
    newMembersOnly: boolean;
    checkInOpensAt: Date;
    checkInClosesAt: Date;
  };
  /** El término de la ocasión ya cerró sus puntos. */
  termClosed: boolean;
  /** `null` si la persona no tiene membresía. */
  membership: MembershipRef | null;
  now: Date;
}

/** El primer peldaño del orden: una ocasión que no está abierta no recibe registros. */
export function closedToSelf(status: OccasionStatus): "DRAFT" | "CANCELLED" | "CLOSED" | null {
  return status === "OPEN" ? null : status;
}

/**
 * El motivo por el que la persona no puede registrarse por su cuenta, o `null` si puede. «Nuevo» es
 * acá quien entró a la OE en el término de la ocasión.
 */
export function selfCheckInEligibilityDenial(
  facts: SelfCheckInFacts,
): SelfCheckInEligibilityDenial | null {
  const { occasion, membership } = facts;
  const closed = closedToSelf(occasion.status);
  if (closed) {
    return closed;
  }
  if (facts.termClosed) {
    return "TERM_CLOSED";
  }
  const window = windowState(occasion, facts.now);
  if (window === "NOT_OPEN") {
    return "NOT_OPEN_YET";
  }
  if (window !== "OPEN") {
    return "WINDOW_CLOSED";
  }
  if (!membership || !ELIGIBLE_STATUSES.includes(membership.status)) {
    return "NOT_ELIGIBLE";
  }
  if (occasion.newMembersOnly && membership.firstTermId !== occasion.termId) {
    return "NEW_MEMBERS_ONLY";
  }
  return null;
}
